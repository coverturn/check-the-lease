"""Reusable official-law collection, integrity, quotes, and tracking toolkit."""

from __future__ import annotations

from scripts.law.checks import (
    CompletenessFileResult,
    CompletenessReport,
    IntegrityFileResult,
    IntegrityReport,
    QuoteFailure,
    QuotesCheckReport,
    TrackerRow,
    build_review_due_rules,
    build_tracker_rows,
    check_completeness,
    check_integrity,
    check_quotes,
    format_tracker_table,
)
from scripts.law.collectors import (
    CollectedSection,
    collect_chapter,
    collect_page,
    collect_pdf,
    extract_effective_wording,
    extract_pdf_text,
    split_sections_by_regex,
)
from scripts.law.daily import (
    DailyCheckReport,
    DailySourceItem,
    format_daily_report_markdown,
    run_daily_check,
)
from scripts.law.http import (
    DEFAULT_USER_AGENT,
    FetchResult,
    PoliteFetchError,
    PoliteHttpClient,
    html_to_text,
    read_statute_file,
    sha256_text,
    write_statute_file,
)

__all__ = [
    "CollectedSection",
    "CompletenessFileResult",
    "CompletenessReport",
    "DEFAULT_USER_AGENT",
    "DailyCheckReport",
    "DailySourceItem",
    "FetchResult",
    "IntegrityFileResult",
    "IntegrityReport",
    "PoliteFetchError",
    "PoliteHttpClient",
    "QuoteFailure",
    "QuotesCheckReport",
    "TrackerRow",
    "build_review_due_rules",
    "build_tracker_rows",
    "check_completeness",
    "check_integrity",
    "check_quotes",
    "collect_chapter",
    "collect_page",
    "collect_pdf",
    "extract_effective_wording",
    "extract_pdf_text",
    "format_daily_report_markdown",
    "format_tracker_table",
    "html_to_text",
    "read_statute_file",
    "run_daily_check",
    "sha256_text",
    "split_sections_by_regex",
    "write_statute_file",
]
