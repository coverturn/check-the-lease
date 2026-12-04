"""Plain-code source register and fingerprint change-detection package."""

from __future__ import annotations

from engine.sources.checker import UNREACHABLE_ALERT_THRESHOLD, check_sources, fetch_official_page
from engine.sources.register import (
    build_source_register,
    find_verified_rules_without_sources,
    fingerprint_text,
    load_source_register,
    normalize_source_text,
    save_source_register,
)
from engine.sources.schema import (
    SourceCheckStatus,
    SourceDiffItem,
    SourceEntry,
    SourceRegister,
    SourcesCheckReport,
)

__all__ = [
    "SourceCheckStatus",
    "SourceDiffItem",
    "SourceEntry",
    "SourceRegister",
    "SourcesCheckReport",
    "UNREACHABLE_ALERT_THRESHOLD",
    "build_source_register",
    "check_sources",
    "fetch_official_page",
    "find_verified_rules_without_sources",
    "fingerprint_text",
    "load_source_register",
    "normalize_source_text",
    "save_source_register",
]
