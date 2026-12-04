"""Command-line interface for running contract scans locally."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from engine.db import (
    diff_rules_against_db,
    format_import_history,
    format_rule_diff,
    get_import_history,
    load_pack_into_db,
    run_migrations,
)
from engine.llm import GroqLLM, LLMClient, LLMProviderError, LLMRateLimitError
from engine.packs import (
    ExportSchemaValidationError,
    Pack,
    PackLoadError,
    RuleImportError,
    export_coverage_json,
    export_rules_for_place,
    finalize_rules_for_place,
    format_batch_import_line,
    import_rules_directory,
    import_rules_for_place,
    load_pack,
    load_place_approvals,
    parse_place_approval_spec,
)
from engine.pipeline import Intake, PipelineError, PipelineRunResult, run_pipeline
from engine.retrieval import Embedder, FakeEmbedder, LocalEmbedder, create_retriever
from engine.sources import (
    build_source_register,
    check_sources,
    load_source_register,
    save_source_register,
)


def _build_parser() -> argparse.ArgumentParser:
    """Create the argument parser for ``python -m engine``."""
    parser = argparse.ArgumentParser(
        prog="python -m engine",
        description="Run the Check the Lease 2.0 contract analysis engine.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    scan_parser = subparsers.add_parser("scan", help="Scan a contract file and print JSON.")
    scan_parser.add_argument("file", type=Path, help="Path to the PDF, DOCX, or text file.")
    scan_parser.add_argument("--state", required=True, help="Jurisdiction code or name (e.g. CA).")
    scan_parser.add_argument(
        "--stage",
        choices=["before", "already"],
        default="before",
        help="Signing stage (default: before).",
    )
    scan_parser.add_argument(
        "--perspective",
        choices=["renter", "landlord", "both"],
        default="renter",
        help="Review perspective (default: renter).",
    )
    scan_parser.add_argument(
        "--language",
        choices=["en", "es"],
        default="en",
        help="Output language (default: en).",
    )
    scan_parser.add_argument(
        "--is-parent", action="store_true", help="Include parent considerations."
    )
    scan_parser.add_argument(
        "--receives-housing-aid", action="store_true", help="User receives housing assistance."
    )
    scan_parser.add_argument("--is-student", action="store_true", help="User is a student.")
    scan_parser.add_argument(
        "--reviewing-for-someone-else",
        action="store_true",
        help="Reviewing on behalf of someone else.",
    )
    scan_parser.add_argument(
        "--pack-path",
        type=Path,
        default=None,
        help="Override PACK_PATH environment variable.",
    )
    scan_parser.add_argument(
        "--metrics-out",
        type=Path,
        default=None,
        help="Optional JSON file path to record scan measurements (contains no lease text).",
    )

    db_parser = subparsers.add_parser("db", help="Manage the local PostgreSQL+pgvector database.")
    db_subparsers = db_parser.add_subparsers(dest="db_command", required=True)
    migrate_parser = db_subparsers.add_parser("migrate", help="Apply pending SQL migrations.")
    migrate_parser.add_argument(
        "--database-url",
        default=None,
        help="Override DATABASE_URL environment variable.",
    )
    load_parser = db_subparsers.add_parser(
        "load-pack", help="Embed and upsert the pack at PACK_PATH into PostgreSQL."
    )
    load_parser.add_argument(
        "--pack-path",
        type=Path,
        default=None,
        help="Override PACK_PATH environment variable.",
    )
    load_parser.add_argument(
        "--database-url",
        default=None,
        help="Override DATABASE_URL environment variable.",
    )
    load_parser.add_argument(
        "--hash-embed",
        action="store_true",
        help="Use deterministic offline hash embeddings (fast, no ONNX model download).",
    )

    sources_parser = subparsers.add_parser(
        "sources", help="Plain-code statutory source register and fingerprint change checks."
    )
    sources_subparsers = sources_parser.add_subparsers(dest="sources_command", required=True)
    src_build = sources_subparsers.add_parser(
        "build", help="Build or refresh sources.yaml from a pack's statutes and rules."
    )
    src_build.add_argument(
        "--pack-path",
        type=Path,
        default=None,
        help="Pack directory (overrides PACK_PATH).",
    )
    src_check = sources_subparsers.add_parser(
        "check",
        help="Fetch registered sources politely, save snapshots, and downgrade changed rules.",
    )
    src_check.add_argument(
        "--pack-path",
        type=Path,
        default=None,
        help="Pack directory (overrides PACK_PATH).",
    )
    src_check.add_argument(
        "--report-path",
        type=Path,
        default=None,
        help="Output path for sources-report.json (default: <pack-path>/sources-report.json).",
    )
    src_check.add_argument(
        "--delay",
        type=float,
        default=1.0,
        help="Polite delay in seconds between official requests (default: 1.0).",
    )
    src_check.add_argument(
        "--apply",
        action="store_true",
        help="Explicitly apply downgrades and update sources.yaml/rules/verification files.",
    )
    src_check.add_argument(
        "--no-update",
        action="store_true",
        help="Report-only (now the default unless --apply is given).",
    )

    rules_parser = subparsers.add_parser("rules", help="Manage audited rules inside a pack.")
    rules_subparsers = rules_parser.add_subparsers(dest="rules_command", required=True)
    rules_import = rules_subparsers.add_parser(
        "import",
        help="Validate and import an audited rule file for one place, marking rules confirmed.",
    )
    rules_import.add_argument(
        "file",
        type=Path,
        help="Path to the audited YAML rule file (e.g. rewrite/TX-final-rules.yaml).",
    )
    rules_import.add_argument(
        "--place",
        required=True,
        help="Jurisdiction code to update (e.g. TX).",
    )
    rules_import.add_argument(
        "--approved-by",
        default=None,
        help="Required reviewer/owner name approving the import.",
    )
    rules_import.add_argument(
        "--approved-on",
        required=True,
        help="Approval date in YYYY-MM-DD format.",
    )
    rules_import.add_argument(
        "--pack-path",
        type=Path,
        default=None,
        help="Target pack directory (overrides PACK_PATH; defaults to packs/full when unset).",
    )
    rules_import.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate everything and print planned changes without modifying any file.",
    )
    rules_import.add_argument(
        "--approval-stage",
        choices=["provisional", "final"],
        default="provisional",
        help="Approval stage recorded on imported active rules (default: provisional).",
    )
    rules_import.add_argument(
        "--database-url",
        default=None,
        help="PostgreSQL URL for recording the append-only import audit trail.",
    )
    rules_import.add_argument(
        "--no-audit",
        action="store_true",
        help="Allow a real import without a configured database (skips audit trail).",
    )
    rules_import_dir = rules_subparsers.add_parser(
        "import-dir",
        help="Batch dry-run or per-place approved import for every <ST>-final-rules.yaml in a dir.",
    )
    rules_import_dir.add_argument(
        "folder",
        type=Path,
        help="Folder containing <ST>-final-rules.yaml files.",
    )
    rules_import_dir.add_argument(
        "--pack-path",
        type=Path,
        default=None,
        help="Target pack directory (overrides PACK_PATH; defaults to packs/full when unset).",
    )
    rules_import_dir.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate every place and print one line per place without modifying files.",
    )
    rules_import_dir.add_argument(
        "--approved-by",
        default=None,
        help="Approver name (for dry-run or single-place real run).",
    )
    rules_import_dir.add_argument(
        "--approved-on",
        default=None,
        help="Approval date YYYY-MM-DD (for dry-run or single-place real run).",
    )
    rules_import_dir.add_argument(
        "--approvals",
        type=Path,
        default=None,
        help="YAML file mapping PLACE -> {approved_by, approved_on} for real multi-place runs.",
    )
    rules_import_dir.add_argument(
        "--place-approval",
        action="append",
        default=[],
        help="Per-place approval in PLACE=approver:YYYY-MM-DD form (repeatable).",
    )
    rules_import_dir.add_argument(
        "--approval-stage",
        choices=["provisional", "final"],
        default="provisional",
        help="Approval stage recorded on imported active rules (default: provisional).",
    )
    rules_import_dir.add_argument(
        "--database-url",
        default=None,
        help="PostgreSQL URL for recording the append-only import audit trail.",
    )
    rules_import_dir.add_argument(
        "--no-audit",
        action="store_true",
        help="Allow a real batch import without a configured database (skips audit trail).",
    )
    rules_finalize = rules_subparsers.add_parser(
        "finalize",
        help="Promote a place's confirmed provisional rules to final and log to audit trail.",
    )
    rules_finalize.add_argument(
        "--place",
        required=True,
        help="Jurisdiction code to finalize (e.g. TX).",
    )
    rules_finalize.add_argument(
        "--approved-by",
        required=True,
        help="Required reviewer/owner name approving finalization.",
    )
    rules_finalize.add_argument(
        "--approved-on",
        required=True,
        help="Final approval date in YYYY-MM-DD format.",
    )
    rules_finalize.add_argument(
        "--pack-path",
        type=Path,
        default=None,
        help="Optional pack directory to update alongside the database.",
    )
    rules_finalize.add_argument(
        "--database-url",
        default=None,
        help="Override DATABASE_URL environment variable.",
    )
    rules_finalize.add_argument(
        "--pack-id",
        default=None,
        help="Optional pack_id in the database (defaults to most recently loaded pack).",
    )
    rules_finalize.add_argument(
        "--no-audit",
        action="store_true",
        help="Allow finalize without a configured database (skips audit trail).",
    )
    rules_diff = rules_subparsers.add_parser(
        "diff",
        help="Show rule-by-rule changes an import would make against the database (no writes).",
    )
    rules_diff.add_argument(
        "file",
        type=Path,
        help="Path to the audited YAML rule file (e.g. rewrite/TX-final-rules.yaml).",
    )
    rules_diff.add_argument(
        "--place",
        required=True,
        help="Jurisdiction code to compare (e.g. TX).",
    )
    rules_diff.add_argument(
        "--database-url",
        default=None,
        help="Override DATABASE_URL environment variable.",
    )
    rules_diff.add_argument(
        "--pack-id",
        default=None,
        help="Optional pack_id in the database (defaults to most recently loaded pack).",
    )
    rules_history = rules_subparsers.add_parser(
        "history",
        help="Print the append-only rule import audit trail for a place.",
    )
    rules_history.add_argument(
        "--place",
        required=True,
        help="Jurisdiction code to inspect (e.g. TX).",
    )
    rules_history.add_argument(
        "--database-url",
        default=None,
        help="Override DATABASE_URL environment variable.",
    )
    rules_history.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Optional maximum number of most recent audit rows to print.",
    )
    rules_export = rules_subparsers.add_parser(
        "export",
        help="Export one JSON file per place for the front-end rule loader.",
    )
    rules_export.add_argument(
        "--place",
        required=True,
        help="Jurisdiction code to export (e.g. TX) or ALL for every jurisdiction in the pack.",
    )
    rules_export.add_argument(
        "--pack-path",
        type=Path,
        default=None,
        help="Source pack directory (overrides PACK_PATH; defaults to packs/full when unset).",
    )
    rules_export.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help="Output directory for <PLACE>.json files (default: <pack-path>/exports).",
    )
    rules_export.add_argument(
        "--out",
        type=Path,
        default=None,
        help="Optional explicit output file path (single --place only).",
    )
    rules_export.add_argument(
        "--database-url",
        default=None,
        help="Optional PostgreSQL URL used to compute coverage.json directly from the database.",
    )
    rules_export.add_argument(
        "--require-db",
        action="store_true",
        help="Refuse to write coverage.json unless DATABASE_URL or --database-url is available.",
    )
    return parser


def _build_metrics_payload(
    run_result: PipelineRunResult,
    pack: Pack,
    retriever_name: str,
) -> dict[str, Any]:
    """Build a privacy-safe metrics dictionary with counts, tokens, timings, and cost only."""
    traces = run_result.traces
    result = run_result.result
    total_calls = sum(t.model_calls for t in traces)
    total_in = sum(t.prompt_tokens for t in traces)
    total_out = sum(t.completion_tokens for t in traces)
    total_tokens = sum(t.total_tokens for t in traces)
    total_duration_ms = round(sum(t.duration_ms for t in traces), 2)
    step_costs = [t.cost_usd for t in traces if t.cost_usd is not None]
    total_cost_usd = round(sum(step_costs), 8) if step_costs else None
    model = next((t.model for t in traces if t.model), None)

    severity_counts = {"high": 0, "medium": 0, "low": 0}
    for issue in result.potential_issues:
        severity_counts[issue.severity] = severity_counts.get(issue.severity, 0) + 1

    return {
        "recorded_at": datetime.now(UTC).isoformat(),
        "pack_id": pack.config.id,
        "pack_version": pack.version_tag(),
        "retriever": retriever_name,
        "model": model,
        "total_model_calls": total_calls,
        "total_prompt_tokens": total_in,
        "total_completion_tokens": total_out,
        "total_tokens": total_tokens,
        "total_duration_ms": total_duration_ms,
        "total_cost_usd": total_cost_usd,
        "steps": [
            {
                "step": t.step,
                "model_calls": t.model_calls,
                "prompt_tokens": t.prompt_tokens,
                "completion_tokens": t.completion_tokens,
                "total_tokens": t.total_tokens,
                "duration_ms": t.duration_ms,
                "cost_usd": t.cost_usd,
                "status": t.status,
                "model": t.model,
            }
            for t in traces
        ],
        "result_counts": {
            "key_terms": len(result.key_terms),
            "potential_issues": len(result.potential_issues),
            "potential_issues_by_severity": severity_counts,
            "escalated_issues": sum(1 for i in result.potential_issues if i.escalated),
            "scan_escalated": result.escalated,
            "warnings": len(result.warnings),
            "missing_protections": result.stats.missing_protections,
            "questions": result.stats.questions,
            "rule_ids": len(result.rule_ids),
            "confidence": result.confidence,
        },
    }


def _format_summary_line(metrics: dict[str, Any]) -> str:
    """Format a compact one-line scan summary for stderr."""
    duration_s = metrics["total_duration_ms"] / 1000.0
    cost = metrics["total_cost_usd"]
    cost_str = f"${cost:.6f}" if cost is not None else "n/a"
    return (
        f"Scan summary: {metrics['total_model_calls']} calls | "
        f"{metrics['total_prompt_tokens']} in / {metrics['total_completion_tokens']} out tokens "
        f"({metrics['total_tokens']} total) | {duration_s:.2f}s | {cost_str}"
    )


def run_cli(
    argv: Sequence[str] | None = None,
    *,
    pack: Pack | None = None,
    llm: LLMClient | None = None,
) -> int:
    """Execute the CLI and return a process exit code."""
    parser = _build_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)

    if args.command == "db":
        if args.db_command == "migrate":
            try:
                applied = run_migrations(args.database_url)
            except Exception as exc:
                print(f"Error: database migration failed ({type(exc).__name__}).", file=sys.stderr)
                return 1
            if applied:
                print(f"Applied migrations: {', '.join(applied)}")
            else:
                print("Database is already up to date.")
            return 0
        if args.db_command == "load-pack":
            try:
                active_pack = pack if pack is not None else load_pack(args.pack_path)
                embedder: Embedder = FakeEmbedder() if args.hash_embed else LocalEmbedder()
                summary = load_pack_into_db(
                    active_pack,
                    embedder,
                    database_url=args.database_url,
                )
            except (PackLoadError, ExportSchemaValidationError) as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 1
            except Exception as exc:
                print(f"Error: loading pack failed ({type(exc).__name__}).", file=sys.stderr)
                return 1
            print(
                f"Loaded {summary.jurisdictions} jurisdictions, {summary.rules} rules, "
                f"{summary.statute_chunks} statute chunks "
                f"(pack {summary.pack_id} version {summary.pack_version}, "
                f"peak_memory_mb={summary.peak_memory_mb:.1f})"
            )
            return 0
        parser.print_help()
        return 2

    if args.command == "sources":
        import os

        raw_pack = str(args.pack_path) if args.pack_path else os.environ.get("PACK_PATH", "")
        if not raw_pack.strip():
            print("Error: --pack-path or PACK_PATH is required.", file=sys.stderr)
            return 1
        target_pack = Path(raw_pack).expanduser()
        if args.sources_command == "build":
            try:
                loaded_pack = pack if pack is not None else load_pack(target_pack)
                reg_path = target_pack / "sources.yaml"
                existing = load_source_register(reg_path) if reg_path.is_file() else None
                register = build_source_register(loaded_pack, existing=existing)
                save_source_register(reg_path, register)
            except Exception as exc:
                print(f"Error: building source register failed ({exc}).", file=sys.stderr)
                return 1
            print(f"Registered {len(register.sources)} sources in {reg_path}")
            return 0
        if args.sources_command == "check":
            try:
                apply_changes = bool(args.apply) and not bool(args.no_update)
                report = check_sources(
                    target_pack,
                    report_path=args.report_path,
                    delay_seconds=args.delay,
                    update_files=apply_changes,
                )
            except Exception as exc:
                print(f"Error: source check failed ({exc}).", file=sys.stderr)
                return 1
            print(
                f"Checked {report.total_sources} sources: "
                f"unchanged={report.unchanged}, changed={report.changed}, "
                f"unreachable={report.unreachable}, "
                f"downgraded_rules={len(report.downgraded_rules)}"
            )
            return 0
        parser.print_help()
        return 2

    if args.command == "rules":
        import os

        if args.rules_command == "import":
            raw_pack = str(args.pack_path) if args.pack_path else os.environ.get("PACK_PATH", "")
            target_pack = (
                Path(raw_pack).expanduser() if raw_pack.strip() else Path("packs/full")
            )
            try:
                import_summary = import_rules_for_place(
                    args.file,
                    place=args.place,
                    approved_by=args.approved_by,
                    approved_on=args.approved_on,
                    pack_path=target_pack,
                    dry_run=args.dry_run,
                    database_url=args.database_url,
                    approval_stage=args.approval_stage,
                    no_audit=args.no_audit,
                )
            except RuleImportError as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 1
            prefix = "[DRY RUN] " if import_summary.dry_run else ""
            print(
                f"{prefix}{import_summary.place}: "
                f"added={len(import_summary.added)}, "
                f"updated/confirmed={len(import_summary.updated)}, "
                f"retired={len(import_summary.retired)} "
                f"(approved_by={import_summary.approved_by}, "
                f"approved_on={import_summary.approved_on.isoformat()})"
            )
            if import_summary.added:
                print(f"  + add/confirm: {', '.join(import_summary.added)}")
            if import_summary.updated:
                print(f"  ~ update/confirm: {', '.join(import_summary.updated)}")
            if import_summary.retired:
                print(f"  - retire: {', '.join(import_summary.retired)}")
            return 0
        if args.rules_command == "import-dir":
            raw_pack = str(args.pack_path) if args.pack_path else os.environ.get("PACK_PATH", "")
            target_pack = (
                Path(raw_pack).expanduser() if raw_pack.strip() else Path("packs/full")
            )
            try:
                per_place_map = (
                    load_place_approvals(args.approvals) if args.approvals is not None else {}
                )
                for spec in args.place_approval:
                    code_spec, approver_spec, date_spec = parse_place_approval_spec(spec)
                    per_place_map[code_spec] = (approver_spec, date_spec)
                batch_summary = import_rules_directory(
                    args.folder,
                    pack_path=target_pack,
                    dry_run=args.dry_run,
                    approved_by=args.approved_by,
                    approved_on=args.approved_on,
                    place_approvals=per_place_map or None,
                    database_url=args.database_url,
                    approval_stage=args.approval_stage,
                    no_audit=args.no_audit,
                )
            except RuleImportError as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 1
            for place_res in batch_summary.places:
                print(format_batch_import_line(place_res, dry_run=batch_summary.dry_run))
            return 1 if batch_summary.has_refusals else 0
        if args.rules_command == "finalize":
            raw_pack = str(args.pack_path) if args.pack_path else os.environ.get("PACK_PATH", "")
            opt_pack: Path | None = Path(raw_pack).expanduser() if raw_pack.strip() else None
            try:
                fin = finalize_rules_for_place(
                    place=args.place,
                    approved_by=args.approved_by,
                    approved_on=args.approved_on,
                    pack_path=opt_pack,
                    database_url=args.database_url,
                    pack_id=args.pack_id,
                    no_audit=args.no_audit,
                )
            except RuleImportError as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 1
            print(
                f"Finalized {fin.place}: {len(fin.finalized_rule_ids)} rules moved from "
                f"provisional to final (approved_by={fin.approved_by}, "
                f"approved_on={fin.approved_on.isoformat()}, "
                f"audit_rows={fin.audit_rows_recorded})"
            )
            return 0
        if args.rules_command == "diff":
            try:
                diff_report = diff_rules_against_db(
                    args.file,
                    place=args.place,
                    database_url=args.database_url,
                    pack_id=args.pack_id,
                )
            except Exception as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 1
            print(format_rule_diff(diff_report), end="")
            return 0
        if args.rules_command == "history":
            try:
                records = get_import_history(
                    args.place,
                    database_url=args.database_url,
                    limit=args.limit,
                )
            except Exception as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 1
            print(format_import_history(args.place, records), end="")
            return 0
        if args.rules_command == "export":
            raw_pack = str(args.pack_path) if args.pack_path else os.environ.get("PACK_PATH", "")
            target_pack = (
                Path(raw_pack).expanduser() if raw_pack.strip() else Path("packs/full")
            )
            dest_dir = args.out_dir if args.out_dir is not None else (target_pack / "exports")
            try:
                loaded_pack = load_pack(target_pack)
                if args.place.strip().upper() == "ALL":
                    if args.out is not None:
                        print("Error: --out cannot be combined with --place ALL.", file=sys.stderr)
                        return 2
                    written = 0
                    for code in sorted(loaded_pack.config.jurisdictions):
                        export_rules_for_place(
                            place=code,
                            pack_path=target_pack,
                            out_dir=dest_dir,
                        )
                        written += 1
                    cov_file, cov_summary = export_coverage_json(
                        out_dir=dest_dir,
                        pack=loaded_pack,
                        database_url=args.database_url,
                        require_db=args.require_db,
                    )
                    print(
                        f"Exported {written} place JSON files + {cov_file.name} "
                        f"(source={cov_summary.source}, "
                        f"places_with_confirmed={cov_summary.places_with_confirmed_rules}, "
                        f"confirmed={cov_summary.confirmed}, "
                        f"not_confirmed={cov_summary.not_confirmed}, "
                        f"retired={cov_summary.retired})."
                    )
                    return 0
                out_file, exported = export_rules_for_place(
                    place=args.place,
                    pack_path=target_pack,
                    out_dir=dest_dir,
                    out_path=args.out,
                )
                cov_dir = out_file.parent
                cov_file, _ = export_coverage_json(
                    out_dir=cov_dir,
                    pack=loaded_pack,
                    database_url=args.database_url,
                    require_db=args.require_db,
                )
            except (PackLoadError, ExportSchemaValidationError) as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 1
            print(
                f"Exported {exported.code} ({len(exported.rules)} rules: "
                f"confirmed={exported.confirmed_count}, "
                f"not_confirmed={exported.not_confirmed_count}, "
                f"retired={exported.retired_count}) -> {out_file} (+ {cov_file.name})"
            )
            return 0
        parser.print_help()
        return 2

    if args.command != "scan":
        parser.print_help()
        return 2

    file_path: Path = args.file
    try:
        file_bytes = file_path.read_bytes()
    except OSError as exc:
        print(f"Error: could not read file '{file_path}': {exc.strerror or exc}", file=sys.stderr)
        return 1

    intake = Intake(
        state=args.state,
        stage=args.stage,
        perspective=args.perspective,
        is_parent=args.is_parent,
        receives_housing_aid=args.receives_housing_aid,
        is_student=args.is_student,
        reviewing_for_someone_else=args.reviewing_for_someone_else,
        language=args.language,
    )

    try:
        active_pack = pack if pack is not None else load_pack(args.pack_path)
        active_llm = llm if llm is not None else GroqLLM()
        active_retriever = create_retriever(active_pack)
        run_result = run_pipeline(
            file_bytes, intake, active_pack, active_llm, retriever=active_retriever
        )
    except PackLoadError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    except PipelineError as exc:
        print(f"Error ({exc.code}): {exc.user_message}", file=sys.stderr)
        return 1
    except LLMRateLimitError:
        print(
            "Error (RATE_LIMITED): Model provider is busy right now. Try again shortly.",
            file=sys.stderr,
        )
        return 1
    except LLMProviderError:
        print(
            "Error (PROVIDER_UNAVAILABLE): Could not complete the model call. "
            "Check that GROQ_API_KEY is set and try again.",
            file=sys.stderr,
        )
        return 1

    print(json.dumps(run_result.result.model_dump(mode="json"), indent=2, ensure_ascii=False))
    metrics = _build_metrics_payload(run_result, active_pack, type(active_retriever).__name__)
    if args.metrics_out is not None:
        args.metrics_out.parent.mkdir(parents=True, exist_ok=True)
        args.metrics_out.write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")
    print(_format_summary_line(metrics), file=sys.stderr)
    return 0
