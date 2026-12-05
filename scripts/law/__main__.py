"""CLI entrypoint for ``python -m scripts.law ...``."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from datetime import date
from pathlib import Path

from scripts.law.checks import (
    build_review_due_rules,
    build_tracker_rows,
    check_completeness,
    check_integrity,
    check_quotes,
    format_tracker_table,
)
from scripts.law.collectors import collect_chapter, collect_page, collect_pdf
from scripts.law.daily import run_daily_check
from scripts.law.http import DEFAULT_TIMEOUT_SECONDS, PoliteHttpClient


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m scripts.law",
        description="Reusable official-law collection, integrity, quotes, and tracking toolkit.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    # 1-3: collect (page | chapter | pdf)
    collect_parser = subparsers.add_parser("collect", help="Collect official statute text.")
    collect_sub = collect_parser.add_subparsers(dest="collect_mode", required=True)

    p_page = collect_sub.add_parser("page", help="Collect one section from one official URL.")
    p_page.add_argument("--url", required=True)
    p_page.add_argument("--out", type=Path, required=True)
    p_page.add_argument("--citation", required=True)
    p_page.add_argument("--collected-by", required=True)
    p_page.add_argument("--start-regex", default=None)
    p_page.add_argument("--end-regex", default=None)
    p_page.add_argument("--date", default=None, help="Override fetch date (YYYY-MM-DD).")
    p_page.add_argument("--delay", type=float, default=1.0)

    for mode_name, mode_help in [
        ("chapter", "Collect a whole chapter HTML page and split by section regex."),
        ("pdf", "Collect a whole chapter official PDF (via pdftotext) and split by section regex."),
    ]:
        p_multi = collect_sub.add_parser(mode_name, help=mode_help)
        p_multi.add_argument("--url", required=True)
        p_multi.add_argument("--out-dir", type=Path, required=True)
        p_multi.add_argument("--section-regex", required=True)
        p_multi.add_argument("--citation-prefix", default="")
        p_multi.add_argument("--slug-prefix", default="")
        p_multi.add_argument("--collected-by", required=True)
        p_multi.add_argument("--date", default=None, help="Override fetch date (YYYY-MM-DD).")
        p_multi.add_argument("--delay", type=float, default=1.0)

    # 4a: integrity
    p_int = subparsers.add_parser(
        "integrity",
        help="Re-download each statute's source_url and verify every paragraph appears on page.",
    )
    p_int.add_argument("--statutes-dir", type=Path, required=True)
    p_int.add_argument("--report-out", type=Path, default=None)
    p_int.add_argument("--delay", type=float, default=1.0)

    # 4b: completeness
    p_comp = subparsers.add_parser(
        "completeness",
        help="Flag statute files that contain only history or notes and no operative text.",
    )
    p_comp.add_argument("--statutes-dir", type=Path, required=True)
    p_comp.add_argument("--report-out", type=Path, default=None)

    # 5: quotes
    p_quotes = subparsers.add_parser(
        "quotes",
        help="Verify every quote in a rules YAML file is an exact substring of its statute file.",
    )
    p_quotes.add_argument("--rules-file", type=Path, required=True)
    p_quotes.add_argument(
        "--statutes-dir",
        type=Path,
        default=None,
        help="Statutes directory (optional when statutes/ sits beside final-rules.yaml).",
    )

    # 7: tracker
    p_track = subparsers.add_parser(
        "tracker",
        help="Print one status row per place (sections, integrity, rule counts, last checked).",
    )
    p_track.add_argument("--pack-path", type=Path, required=True)
    p_track.add_argument("--integrity-report", type=Path, default=None)

    # 8: daily check runner (report-only by default; --apply runs Day-11 downgrades)
    p_daily = subparsers.add_parser(
        "daily",
        help="Re-download sources politely, compare fingerprints, and write a Markdown report.",
    )
    p_daily.add_argument("--pack", type=Path, required=True, help="Pack directory to check.")
    p_daily.add_argument(
        "--report",
        type=Path,
        required=True,
        help="Markdown report file path to write (unchanged, changed, unreachable).",
    )
    p_daily.add_argument("--delay", type=float, default=1.0)
    p_daily.add_argument(
        "--apply",
        action="store_true",
        help="Also run the Day-11 downgrade path to mark changed rules not_confirmed.",
    )

    return parser


def run_law_cli(
    argv: Sequence[str] | None = None,
    *,
    http: PoliteHttpClient | None = None,
) -> int:
    """Run the ``scripts.law`` CLI and return a process exit code."""
    parser = _build_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)

    if args.command == "collect":
        fetched_date = date.fromisoformat(args.date) if args.date else None
        owns_http = http is None
        active_http = (
            http
            if http is not None
            else PoliteHttpClient(timeout=DEFAULT_TIMEOUT_SECONDS, delay_seconds=args.delay)
        )
        try:
            if args.collect_mode == "page":
                sec = collect_page(
                    url=args.url,
                    out_path=args.out,
                    citation=args.citation,
                    collected_by=args.collected_by,
                    http=active_http,
                    start_regex=args.start_regex,
                    end_regex=args.end_regex,
                    date_fetched=fetched_date,
                )
                print(f"Collected 1 section -> {sec.path}")
                return 0
            if args.collect_mode == "chapter":
                saved = collect_chapter(
                    url=args.url,
                    out_dir=args.out_dir,
                    section_regex=args.section_regex,
                    citation_prefix=args.citation_prefix,
                    slug_prefix=args.slug_prefix,
                    collected_by=args.collected_by,
                    http=active_http,
                    date_fetched=fetched_date,
                )
                print(f"Collected {len(saved)} sections into {args.out_dir}")
                return 0
            if args.collect_mode == "pdf":
                saved = collect_pdf(
                    url=args.url,
                    out_dir=args.out_dir,
                    section_regex=args.section_regex,
                    citation_prefix=args.citation_prefix,
                    slug_prefix=args.slug_prefix,
                    collected_by=args.collected_by,
                    http=active_http,
                    date_fetched=fetched_date,
                )
                print(f"Collected {len(saved)} PDF sections into {args.out_dir}")
                return 0
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1
        finally:
            if owns_http:
                active_http.close()

    if args.command == "integrity":
        owns_http = http is None
        active_http = (
            http
            if http is not None
            else PoliteHttpClient(timeout=DEFAULT_TIMEOUT_SECONDS, delay_seconds=args.delay)
        )
        try:
            report = check_integrity(args.statutes_dir, http=active_http)
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1
        finally:
            if owns_http:
                active_http.close()
        if args.report_out is not None:
            args.report_out.parent.mkdir(parents=True, exist_ok=True)
            args.report_out.write_text(
                json.dumps(report.model_dump(mode="json"), indent=2) + "\n",
                encoding="utf-8",
            )
        print(
            f"Integrity: {report.passed_files}/{report.total_files} passed "
            f"(exact={report.exact_passed_files}, failed={report.failed_files})"
        )
        return 0 if report.failed_files == 0 else 1

    if args.command == "completeness":
        try:
            comp_report = check_completeness(args.statutes_dir)
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1
        if args.report_out is not None:
            args.report_out.parent.mkdir(parents=True, exist_ok=True)
            args.report_out.write_text(
                json.dumps(comp_report.model_dump(mode="json"), indent=2) + "\n",
                encoding="utf-8",
            )
        print(
            f"Completeness: {comp_report.complete_files}/{comp_report.total_files} complete "
            f"(flagged={comp_report.flagged_files})"
        )
        for item in comp_report.files:
            if not item.complete:
                print(f"  FLAG {item.place}/{item.file}: {item.reason}")
        return 0 if comp_report.flagged_files == 0 else 1

    if args.command == "quotes":
        try:
            q_report = check_quotes(args.rules_file, args.statutes_dir)
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1
        print(
            f"Quotes: {q_report.passed_quotes}/{q_report.total_quotes} passed "
            f"(failed={q_report.failed_quotes})"
        )
        for fail in q_report.failures:
            print(f"  FAIL {fail.rule_id} [{fail.file}]: {fail.reason}", file=sys.stderr)
        return 0 if q_report.passed else 1

    if args.command == "tracker":
        try:
            rows = build_tracker_rows(
                args.pack_path, integrity_report_path=args.integrity_report
            )
            review_due = build_review_due_rules(args.pack_path)
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1
        print(format_tracker_table(rows, review_due=review_due), end="")
        return 0

    if args.command == "daily":
        owns_http = http is None
        active_http = (
            http
            if http is not None
            else PoliteHttpClient(timeout=DEFAULT_TIMEOUT_SECONDS, delay_seconds=args.delay)
        )
        try:
            daily_report = run_daily_check(
                args.pack,
                report_path=args.report,
                http=active_http,
                delay_seconds=args.delay,
                apply=args.apply,
            )
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2
        finally:
            if owns_http:
                active_http.close()
        print(
            f"Daily check ({'applied' if daily_report.applied else 'report-only'}): "
            f"total={daily_report.total_sources}, unchanged={daily_report.unchanged}, "
            f"changed={daily_report.changed}, unreachable={daily_report.unreachable}, "
            f"downgraded={len(daily_report.downgraded_rules)} -> {args.report}"
        )
        return daily_report.exit_code

    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(run_law_cli())
