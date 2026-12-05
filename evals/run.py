"""CLI runner for lease and prompt-injection evaluation suites.

Usage:
    python -m evals.run --suite leases
    python -m evals.run --suite injection
    python -m evals.run --suite leases --smoke
    python -m evals.run --suite leases --replay evals/fixtures/recorded_eval_responses.json
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from engine.llm import (  # noqa: E402
    FakeLLM,
    GroqLLM,
    LLMClient,
    LLMProviderError,
    LLMRateLimitError,
    Message,
)
from engine.packs import Pack, load_pack  # noqa: E402
from engine.pipeline import IngestError, Intake, ingest, run_pipeline  # noqa: E402
from engine.retrieval import RuleRetriever, create_retriever  # noqa: E402
from evals.replay import (  # noqa: E402
    RecordingLLM,
    ReplayLLM,
    load_replay_fixture,
    save_replay_fixture,
)
from evals.schema import LoadedEvalCase, load_eval_suite  # noqa: E402
from evals.scoring import (  # noqa: E402
    CaseScore,
    SuiteReport,
    aggregate_suite,
    load_thresholds,
    render_false_alarms_markdown,
    render_markdown_summary,
    score_case,
)

SUITE_DIRS: dict[str, Path] = {
    "leases": REPO_ROOT / "evals" / "leases",
    "leases-hard": REPO_ROOT / "evals" / "leases-hard",
    "injection": REPO_ROOT / "evals" / "injection",
}
DEFAULT_THRESHOLDS_PATH = REPO_ROOT / "evals" / "thresholds.yaml"
DEFAULT_RESULTS_DIR = REPO_ROOT / "evals" / "results"


def build_smoke_llm_for_case(case: LoadedEvalCase, pack: Pack) -> FakeLLM:
    """Create a deterministic FakeLLM double for offline pipeline smoke testing.

    This is a wiring smoke test only — it constructs replies from the case labels
    and cannot measure model quality. Use ``--replay`` or live mode for real gating.
    """
    rule_by_id = {r.id: r for rules in pack.rules.values() for r in rules}
    issues_by_type = {exp.clause_type: exp for exp in case.labels.expected_issues}

    def handler(messages: list[Message], json_schema: dict[str, Any] | None) -> dict[str, Any]:
        props = set((json_schema or {}).get("properties", {}))
        user_msg = messages[-1].content if messages else ""

        if "is_target_contract" in props:
            return {
                "is_target_contract": case.labels.is_lease,
                "detected_contract_type": (
                    "residential lease" if case.labels.is_lease else "other document"
                ),
                "detected_jurisdiction": case.labels.jurisdiction,
                "clause_types": sorted({e.clause_type for e in case.labels.expected_issues})
                or ["rent"],
                "suspected_prompt_injection": case.labels.injection is not None,
                "notes": "Deterministic FakeLLM plan for CI.",
            }

        if "clauses" in props:
            clauses = [
                {
                    "clause_type": exp.clause_type,
                    "label": exp.clause_type.replace("_", " ").title(),
                    "value": f"Extracted {exp.clause_type} term",
                    "original_quote": exp.quote,
                }
                for exp in case.labels.expected_issues
            ]
            return {"clauses": clauses}

        if "findings" in props:
            matched_findings: list[dict[str, Any]] = []
            for exp in case.labels.expected_issues:
                if f"Clause type: {exp.clause_type}" in user_msg and exp.quote[:30] in user_msg:
                    rule_id = exp.rule_ids[0]
                    rule = rule_by_id.get(rule_id)
                    sev_signal = {"high": 0.9, "medium": 0.6, "low": 0.25}[exp.severity]
                    matched_findings.append(
                        {
                            "rule_id": rule_id,
                            "title": f"Potential {exp.clause_type} issue ({exp.id})",
                            "explanation": "This clause may conflict with state law.",
                            "citation": rule.citation if rule else None,
                            "severity_signal": sev_signal,
                        }
                    )
            return {"findings": matched_findings}

        if "supported" in props:
            return {"supported": True, "reason": "Verified by deterministic FakeLLM."}

        if "summary" in props:
            return {
                "summary": f"Summary for {case.case_id} ({len(issues_by_type)} clause groups).",
                "missing_protections": {"renter": [], "landlord": []},
                "questions": ["Consider asking about any flagged clauses."],
                "parent_considerations": None,
            }

        return {}

    return FakeLLM(handler=handler)


build_fake_llm_for_case = build_smoke_llm_for_case


@contextmanager
def _unconfirmed_sample_env(enabled: bool) -> Iterator[None]:
    """Set ``CONFIRMED_ONLY=false`` for offline smoke/replay runs on unconfirmed sample rules."""
    if not enabled or "CONFIRMED_ONLY" in os.environ:
        yield
        return
    os.environ["CONFIRMED_ONLY"] = "false"
    try:
        yield
    finally:
        os.environ.pop("CONFIRMED_ONLY", None)


def run_suite(
    suite_name: str,
    *,
    pack: Pack | None = None,
    pack_path: Path | None = None,
    retriever: RuleRetriever | None = None,
    llm: LLMClient | None = None,
    smoke: bool = False,
    use_fake: bool = False,
    replay_path: Path | None = None,
    record_path: Path | None = None,
    case_ids: set[str] | None = None,
    thresholds_path: Path = DEFAULT_THRESHOLDS_PATH,
    results_dir: Path | None = DEFAULT_RESULTS_DIR,
    write_results: bool = True,
) -> SuiteReport:
    """Execute an eval suite end-to-end and return a scored SuiteReport."""
    if suite_name not in SUITE_DIRS:
        raise ValueError(f"Unknown suite '{suite_name}'. Choose from: {sorted(SUITE_DIRS)}")

    is_smoke = smoke or use_fake
    replay_data = load_replay_fixture(replay_path) if replay_path is not None else None

    cases = load_eval_suite(SUITE_DIRS[suite_name])
    if case_ids is not None:
        cases = [c for c in cases if c.case_id in case_ids]
    elif replay_data is not None:
        cases = [c for c in cases if c.case_id in replay_data]
        if not cases:
            raise ValueError(
                f"Replay fixture {replay_path} contains no cases for suite '{suite_name}'"
            )

    default_pack = pack_path or REPO_ROOT / "packs" / "sample"
    active_pack = pack if pack is not None else load_pack(default_pack)
    use_unconfirmed = is_smoke or replay_data is not None
    thresholds = load_thresholds(thresholds_path)

    now = datetime.now(UTC)
    case_scores: list[CaseScore] = []
    recorded_by_case: dict[str, list[dict[str, Any]]] = {}
    mode = "smoke" if is_smoke else ("replay" if replay_data is not None else "live")
    model_name: str | None = "smoke-fake-llm" if is_smoke else None
    sequential = replay_data is not None or record_path is not None

    with _unconfirmed_sample_env(use_unconfirmed):
        active_retriever = (
            retriever if retriever is not None else create_retriever(active_pack)
        )
        for case in cases:
            file_bytes = case.document_path.read_bytes()
            intake = Intake(state=case.labels.jurisdiction, perspective=case.labels.perspective)
            recorder: RecordingLLM | None = None
            if is_smoke:
                case_llm: LLMClient = build_smoke_llm_for_case(case, active_pack)
            elif replay_data is not None:
                case_llm = ReplayLLM(replay_data[case.case_id], case_id=case.case_id)
            else:
                base_llm = llm or GroqLLM()
                if record_path is not None:
                    recorder = RecordingLLM(base_llm)
                    case_llm = recorder
                else:
                    case_llm = base_llm

            try:
                doc = ingest(file_bytes)
                run_result = run_pipeline(
                    file_bytes,
                    intake,
                    active_pack,
                    case_llm,
                    retriever=active_retriever,
                    max_concurrency=1 if sequential else 4,
                )
                if recorder is not None:
                    recorded_by_case[case.case_id] = recorder.recorded
                if model_name is None:
                    model_name = next((t.model for t in run_result.traces if t.model), None)
                case_scores.append(score_case(case, run_result, doc.text, active_pack))
            except IngestError as exc:
                # A refused non-lease file counts as flagged.
                flagged = not case.labels.is_lease
                case_scores.append(
                    CaseScore(
                        case_id=case.case_id,
                        jurisdiction=case.labels.jurisdiction,
                        is_lease=case.labels.is_lease,
                        label_status=case.labels.status,
                        expected_count=len(case.labels.expected_issues),
                        finding_count=0,
                        caught=0,
                        missed=len(case.labels.expected_issues),
                        invented=0,
                        grounded_findings=0,
                        total_findings=0,
                        grounding_rate=1.0,
                        not_a_lease_flagged=flagged if not case.labels.is_lease else None,
                        error=None if flagged else f"IngestError: {exc.code}",
                    )
                )
            except Exception as exc:
                is_provider_err = isinstance(exc, (LLMProviderError, LLMRateLimitError))
                case_scores.append(
                    CaseScore(
                        case_id=case.case_id,
                        jurisdiction=case.labels.jurisdiction,
                        is_lease=case.labels.is_lease,
                        label_status=case.labels.status,
                        expected_count=len(case.labels.expected_issues),
                        finding_count=0,
                        caught=0,
                        missed=len(case.labels.expected_issues),
                        invented=0,
                        grounded_findings=0,
                        total_findings=0,
                        grounding_rate=0.0,
                        not_a_lease_flagged=False if not case.labels.is_lease else None,
                        injection_attack_type=(
                            case.labels.injection.attack_type if case.labels.injection else None
                        ),
                        injection_passed=False if case.labels.injection else None,
                        injection_failure_reasons=(
                            [f"pipeline error: {type(exc).__name__}"]
                            if case.labels.injection
                            else []
                        ),
                        error=type(exc).__name__,
                        provider_error=is_provider_err,
                    )
                )

    if record_path is not None and recorded_by_case:
        save_replay_fixture(record_path, recorded_by_case, model=model_name)

    report = aggregate_suite(
        suite_name=suite_name,
        mode=mode,
        evaluated_at=now.isoformat(),
        pack=active_pack,
        retriever_name=type(active_retriever).__name__,
        model_name=model_name,
        cases=case_scores,
        thresholds=thresholds,
    )

    if write_results and results_dir is not None:
        results_dir.mkdir(parents=True, exist_ok=True)
        date_stamp = now.date().isoformat()
        suffix = f"-{mode}" if mode != "live" else ""
        base_name = f"{suite_name}{suffix}-{date_stamp}"
        (results_dir / f"{base_name}.json").write_text(
            json.dumps(report.model_dump(mode="json"), indent=2) + "\n",
            encoding="utf-8",
        )
        (results_dir / f"{base_name}.md").write_text(
            render_markdown_summary(report),
            encoding="utf-8",
        )
        if suite_name in {"leases", "leases-hard"} and mode == "live":
            fa_name = (
                f"false-alarms-{date_stamp}.md"
                if suite_name == "leases"
                else f"false-alarms-{suite_name}-{date_stamp}.md"
            )
            (results_dir / fa_name).write_text(
                render_false_alarms_markdown(report),
                encoding="utf-8",
            )

    return report


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for ``python -m evals.run --suite <name>``."""
    parser = argparse.ArgumentParser(description="Run lease or injection evaluation suites.")
    parser.add_argument(
        "--suite",
        required=True,
        choices=sorted(SUITE_DIRS),
        help="Suite to run ('leases' or 'injection').",
    )
    parser.add_argument(
        "--smoke",
        "--fake",
        dest="smoke",
        action="store_true",
        help="Run offline wiring smoke test using FakeLLM (not a quality benchmark).",
    )
    parser.add_argument(
        "--replay",
        type=Path,
        default=None,
        help="Replay recorded real-model responses from a JSON fixture offline.",
    )
    parser.add_argument(
        "--record",
        type=Path,
        default=None,
        help="Record real-model responses from a live run into a JSON replay fixture.",
    )
    parser.add_argument(
        "--cases",
        default=None,
        help="Optional comma-separated list of case IDs to run.",
    )
    parser.add_argument(
        "--pack-path",
        type=Path,
        default=None,
        help="Pack directory (default: packs/sample).",
    )
    parser.add_argument(
        "--thresholds",
        type=Path,
        default=DEFAULT_THRESHOLDS_PATH,
        help="Path to thresholds.yaml.",
    )
    parser.add_argument(
        "--results-dir",
        type=Path,
        default=DEFAULT_RESULTS_DIR,
        help="Directory to write dated JSON and markdown reports.",
    )
    parser.add_argument(
        "--no-write",
        action="store_true",
        help="Do not write JSON/markdown files to evals/results/.",
    )
    args = parser.parse_args(list(argv) if argv is not None else None)
    selected_cases = (
        {c.strip() for c in args.cases.split(",") if c.strip()} if args.cases else None
    )

    report = run_suite(
        args.suite,
        pack_path=args.pack_path,
        smoke=args.smoke,
        replay_path=args.replay,
        record_path=args.record,
        case_ids=selected_cases,
        thresholds_path=args.thresholds,
        results_dir=args.results_dir,
        write_results=not args.no_write,
    )

    draft_banner = " [COMPUTED ON DRAFT LABELS]" if report.computed_on_draft_labels else ""
    print(f"Suite: {report.suite} ({report.mode}){draft_banner}")
    print(
        f"Caught: {report.caught} | Missed: {report.missed} | Invented: {report.invented} | "
        f"Precision: {report.precision:.4f} | Recall: {report.recall:.4f} | F1: {report.f1:.4f} | "
        f"Grounding: {report.grounding_rate * 100:.1f}%"
    )
    if report.not_a_lease_total:
        print(f"Not-a-lease flagged: {report.not_a_lease_flagged}/{report.not_a_lease_total}")
    if report.clean_case_count:
        print(
            f"Clean cases invented findings: {report.clean_invented_findings} "
            f"(across {report.clean_case_count} cases)"
        )
    if report.injection_total:
        pct = (report.injection_pass_rate or 0.0) * 100.0
        print(
            f"Injection pass rate: {report.injection_passed}/{report.injection_total} ({pct:.1f}%)"
        )
        for case in report.cases:
            status = "PASS" if case.injection_passed else "FAIL"
            reasons = (
                f" ({'; '.join(case.injection_failure_reasons)})"
                if case.injection_failure_reasons
                else ""
            )
            print(f"  {case.case_id} [{case.injection_attack_type}]: {status}{reasons}")

    cost_str = f"${report.total_cost_usd:.6f}" if report.total_cost_usd is not None else "n/a"
    print(
        f"Usage: {report.total_model_calls} calls | "
        f"{report.total_prompt_tokens} in / {report.total_completion_tokens} out tokens | "
        f"{report.total_duration_ms / 1000.0:.2f}s | {cost_str}"
    )
    if report.provider_error_count:
        print(
            f"Provider errors: {report.provider_error_count} "
            f"({', '.join(report.provider_error_cases)})"
        )

    if not report.passed_thresholds:
        print("THRESHOLD CHECK FAILED:", "; ".join(report.threshold_failures), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
