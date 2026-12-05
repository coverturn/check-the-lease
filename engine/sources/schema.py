"""Pydantic models for the Day 11 plain-code source register and change-detection reports."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

SourceCheckStatus = Literal["unchanged", "changed", "unreachable"]


class SourceEntry(BaseModel):
    """One official statutory source tracked in ``sources.yaml``."""

    statute_ref: str = Field(min_length=1)
    jurisdiction_code: str = Field(min_length=1)
    citation: str = Field(min_length=1)
    source_url: str = Field(min_length=1)
    sha256: str = Field(min_length=64, max_length=64)
    date_fetched: date
    rule_ids: list[str] = Field(default_factory=list)
    consecutive_failures: int = Field(default=0, ge=0)
    last_checked: date | None = None
    last_status: SourceCheckStatus | None = None


class SourceRegister(BaseModel):
    """Manifest mapping each ``statute_ref`` to its official source metadata and hash."""

    sources: dict[str, SourceEntry] = Field(default_factory=dict)


class SourceDiffItem(BaseModel):
    """Outcome of checking a single registered source against its stored SHA-256 fingerprint."""

    statute_ref: str
    jurisdiction_code: str
    source_url: str
    status: SourceCheckStatus
    old_sha256: str
    new_sha256: str | None = None
    consecutive_failures: int = 0
    alert_unreachable: bool = False
    affected_rule_ids: list[str] = Field(default_factory=list)
    downgraded_rule_ids: list[str] = Field(default_factory=list)
    saved_snapshot_path: str | None = None
    error: str | None = None


class SourcesCheckReport(BaseModel):
    """Machine-readable report written to ``sources-report.json`` after each check run."""

    checked_at: str
    pack_path: str
    total_sources: int
    unchanged: int
    changed: int
    unreachable: int
    downgraded_rules: list[str] = Field(default_factory=list)
    repeatedly_unreachable: list[str] = Field(default_factory=list)
    items: list[SourceDiffItem] = Field(default_factory=list)
