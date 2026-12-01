"""Reusable official-law collection, integrity, quotes, and tracking toolkit."""

from __future__ import annotations

from scripts.law.collectors import (
    CollectedSection,
    collect_chapter,
    collect_page,
    collect_pdf,
    extract_effective_wording,
    extract_pdf_text,
    split_sections_by_regex,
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
    "DEFAULT_USER_AGENT",
    "FetchResult",
    "PoliteFetchError",
    "PoliteHttpClient",
    "collect_chapter",
    "collect_page",
    "collect_pdf",
    "extract_effective_wording",
    "extract_pdf_text",
    "html_to_text",
    "read_statute_file",
    "sha256_text",
    "split_sections_by_regex",
    "write_statute_file",
]
