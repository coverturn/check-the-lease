"""Pydantic models for contract rule packs."""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, date, datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class ScoringThresholds(BaseModel):
    """Numeric thresholds loaded from pack.yaml to drive scoring and escalation."""

    confidence_high_min: float = Field(ge=0.0, le=1.0)
    confidence_medium_min: float = Field(ge=0.0, le=1.0)
    low_confidence_escalate_below: float = Field(ge=0.0, le=1.0)
    # Confidence is the sum of three pieces of evidence, each weighted here. With no
    # matched rule and no verification it is zero, so "low" is reachable.
    rule_match_weight: float = Field(default=0.3, ge=0.0, le=1.0)
    retrieval_weight: float = Field(default=0.3, ge=0.0, le=1.0)
    verified_weight: float = Field(default=0.4, ge=0.0, le=1.0)
    # Kept so packs written for the first scoring formula still load. No longer used.
    base_confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    citation_bonus: float | None = Field(default=None, ge=0.0, le=1.0)
    quote_bonus: float | None = Field(default=None, ge=0.0, le=1.0)
    severity_high_min: float = Field(ge=0.0, le=1.0)
    severity_medium_min: float = Field(ge=0.0, le=1.0)
    min_document_chars: int = Field(ge=1)

    @model_validator(mode="after")
    def _check_ordering(self) -> ScoringThresholds:
        if self.confidence_high_min < self.confidence_medium_min:
            raise ValueError("confidence_high_min must be >= confidence_medium_min")
        if self.severity_high_min < self.severity_medium_min:
            raise ValueError("severity_high_min must be >= severity_medium_min")
        return self


VerificationStatus = Literal["verified", "unverified", "corrected", "superseded"]
RuleStatus = Literal["confirmed", "not_confirmed", "retired"]
ApprovalStage = Literal["provisional", "final"]
STALE_CHECK_DAYS = 120
REVIEW_DUE_WINDOW_DAYS = 60


class RuleQuote(BaseModel):
    """A verbatim supporting quote tied to a specific collected statute file."""

    file: str = Field(min_length=1)
    quote: str = Field(min_length=1)


class RuleVerification(BaseModel):
    """Whether a rule has been checked against the law it cites.

    ``unverified`` is the default on purpose. A rule nobody has checked must
    say so, and nothing built on it may be presented as checked.
    """

    status: VerificationStatus = "unverified"
    checked_on: date | None = None
    source_url: str | None = None
    checked_by: Literal["human", "agent"] | None = None
    quote: str | None = None

    @property
    def is_checked(self) -> bool:
        """True when the rule text was confirmed or corrected against its source."""
        return self.status in ("verified", "corrected")

    def is_stale(self, today: date | None = None) -> bool:
        """True when a checked rule is older than ``STALE_CHECK_DAYS`` (120 days)."""
        if not self.is_checked or self.checked_on is None:
            return False
        ref_date = today if today is not None else datetime.now(UTC).date()
        return (ref_date - self.checked_on).days > STALE_CHECK_DAYS


class Rule(BaseModel):
    """A single jurisdiction rule with optional statutory citation and audit provenance."""

    id: str = Field(min_length=1)
    plain: str | None = None
    plain_es: str | None = None
    text: str | None = None
    full_es: str | None = None
    gaps: list[str] = Field(default_factory=list)
    citation: str | None = None
    clause_types: list[str] = Field(default_factory=list)
    statute_refs: list[str] = Field(default_factory=list)
    quotes: list[RuleQuote] = Field(default_factory=list)
    source_url: str | None = None
    last_checked: date | None = None
    status: RuleStatus = "not_confirmed"
    approval_stage: ApprovalStage | None = None
    review_by: date | None = None
    review_reason: str | None = None
    approved_by: str | None = None
    note: str | None = None
    applies_to: list[str] = Field(default_factory=lambda: ["renter", "landlord"])
    retired: bool = False
    superseded_by: str | None = None
    severity_weight: float | None = Field(default=None, ge=0.0, le=1.0)
    verification: RuleVerification = Field(default_factory=RuleVerification)
    template: bool = False

    @model_validator(mode="after")
    def _sync_retired_status(self) -> Rule:
        if self.status == "retired":
            self.retired = True
        elif self.retired or self.superseded_by:
            self.status = "retired"
        if not self.is_inactive and (self.text is None or not self.text.strip()):
            raise ValueError("Active rule must provide non-empty 'text'")
        return self

    @property
    def is_inactive(self) -> bool:
        """True when a rule has been retired or superseded and must not be retrieved or cited."""
        return self.retired or bool(self.superseded_by) or self.status == "retired"

    @property
    def is_confirmed(self) -> bool:
        """True when an active rule is confirmed directly or via verification.yaml."""
        return (not self.is_inactive) and (
            self.status == "confirmed" or self.verification.is_checked
        )

    @property
    def effective_source_url(self) -> str | None:
        """Return the rule's own source_url or fall back to verification.source_url."""
        return self.source_url or self.verification.source_url

    @property
    def effective_last_checked(self) -> date | None:
        """Return the rule's own last_checked date or fall back to verification.checked_on."""
        return self.last_checked or self.verification.checked_on

    def is_stale(self, today: date | None = None) -> bool:
        """True when a confirmed rule was last checked more than ``STALE_CHECK_DAYS`` ago."""
        if not self.is_confirmed:
            return False
        checked = self.effective_last_checked
        if checked is None:
            return False
        ref_date = today if today is not None else datetime.now(UTC).date()
        return (ref_date - checked).days > STALE_CHECK_DAYS

    def is_review_due(
        self,
        today: date | None = None,
        *,
        window_days: int = REVIEW_DUE_WINDOW_DAYS,
    ) -> bool:
        """True when an active rule's ``review_by`` date is within ``window_days`` or past."""
        if self.is_inactive or self.review_by is None:
            return False
        ref_date = today if today is not None else datetime.now(UTC).date()
        return (self.review_by - ref_date).days <= window_days


class Program(BaseModel):
    """An optional assistance or legal-aid programme for a jurisdiction."""

    name: str = Field(min_length=1)
    org: str | None = None
    who: str | None = None
    what: str | None = None
    category: str | None = None


class StatuteDocument(BaseModel):
    """Official statute text loaded from statutes/<CODE>/*.md with front matter."""

    statute_ref: str = Field(min_length=1)
    jurisdiction_code: str = Field(min_length=1)
    citation: str = Field(min_length=1)
    source_url: str = Field(min_length=1)
    date_fetched: date
    sha256: str | None = None
    collected_by: str | None = None
    filename: str | None = None
    text: str = Field(min_length=1)


class PackConfig(BaseModel):
    """Manifest loaded from pack.yaml."""

    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    version: str | None = None
    contract_type: str = Field(min_length=1)
    jurisdictions: dict[str, str] = Field(min_length=1)
    clause_types: list[str] = Field(min_length=1)
    required_disclaimers: dict[str, str] = Field(min_length=1)
    output_languages: list[str] = Field(min_length=1)
    scoring: ScoringThresholds


class Pack(BaseModel):
    """A validated rule pack loaded into memory."""

    config: PackConfig
    rules: dict[str, list[Rule]]
    programs: dict[str, list[Program]] = Field(default_factory=dict)
    prompts: dict[str, str] = Field(default_factory=dict)
    statutes: dict[str, StatuteDocument] = Field(default_factory=dict)

    def version_tag(self) -> str:
        """Return explicit pack version or a stable SHA-256 content hash."""
        if self.config.version and self.config.version.strip():
            return self.config.version.strip()
        payload = {
            "id": self.config.id,
            "jurisdictions": sorted(self.config.jurisdictions.items()),
            "rules": {
                code: [r.model_dump(mode="json") for r in rules]
                for code, rules in sorted(self.rules.items())
            },
            "statutes": {
                ref: doc.model_dump(mode="json")
                for ref, doc in sorted(self.statutes.items())
            },
        }
        digest = hashlib.sha256(
            json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
        ).hexdigest()
        return digest[:16]

    def resolve_jurisdiction(self, value: str | None) -> str | None:
        """Resolve a jurisdiction code (e.g. 'CA') or name (e.g. 'California') to its code."""
        if not value:
            return None
        trimmed = value.strip()
        if not trimmed:
            return None
        upper = trimmed.upper()
        if upper in self.config.jurisdictions:
            return upper
        lower = trimmed.lower()
        for code, name in self.config.jurisdictions.items():
            if name.lower() == lower:
                return code
        return None

    def jurisdiction_name(self, code: str) -> str:
        """Return the human-readable name for a jurisdiction code."""
        return self.config.jurisdictions.get(code, code)

    def rules_for(self, jurisdiction: str | None) -> list[Rule]:
        """Return all rules for a jurisdiction code or name, or an empty list if unknown."""
        code = self.resolve_jurisdiction(jurisdiction)
        if code is None:
            return []
        return list(self.rules.get(code, []))

    def active_rules_for(self, jurisdiction: str | None) -> list[Rule]:
        """Return active (non-retired, non-superseded) rules for a jurisdiction code or name."""
        return [r for r in self.rules_for(jurisdiction) if not r.is_inactive]

    def programs_for(self, jurisdiction: str | None) -> list[Program]:
        """Return all programmes for a jurisdiction code or name, or an empty list if unknown."""
        code = self.resolve_jurisdiction(jurisdiction)
        if code is None:
            return []
        return list(self.programs.get(code, []))

    def prompt_for(self, step: str) -> str:
        """Return the prompt template for a pipeline step, raising KeyError if absent."""
        if step not in self.prompts:
            raise KeyError(f"Pack '{self.config.id}' has no prompt for step '{step}'")
        return self.prompts[step]

    def disclaimer_for(self, language: str) -> str:
        """Return the required disclaimer for the chosen output language."""
        if language in self.config.required_disclaimers:
            return self.config.required_disclaimers[language]
        return next(iter(self.config.required_disclaimers.values()))
