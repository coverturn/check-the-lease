"""Command-line interface for running contract scans locally."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from engine.db import load_pack_into_db, run_migrations
from engine.llm import GroqLLM, LLMClient, LLMProviderError, LLMRateLimitError
from engine.packs import Pack, PackLoadError, load_pack
from engine.pipeline import Intake, PipelineError, run_pipeline
from engine.retrieval import LocalEmbedder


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
    return parser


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
                summary = load_pack_into_db(
                    active_pack,
                    LocalEmbedder(),
                    database_url=args.database_url,
                )
            except PackLoadError as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 1
            except Exception as exc:
                print(f"Error: loading pack failed ({type(exc).__name__}).", file=sys.stderr)
                return 1
            print(
                f"Loaded {summary.jurisdictions} jurisdictions, {summary.rules} rules, "
                f"{summary.statute_chunks} statute chunks "
                f"(pack {summary.pack_id} version {summary.pack_version})"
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
        run_result = run_pipeline(file_bytes, intake, active_pack, active_llm)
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
    return 0
