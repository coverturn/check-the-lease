"""Typed Pydantic models shared across all eight pipeline steps."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from engine.packs.schema import ApprovalStage, Rule, RuleQuote
from engine.tracing.trace import TraceEntry

Severity = Literal["low", "medium", "high"]
ConfidenceLabel = Literal["low", "medium", "high"]
Perspective = Literal["renter", "landlord", "both"]
Stage = Literal["before", "already"]
Language = Literal["en", "es"]


class Intake(BaseModel):
    """User-supplied context for a scan request."""

    model_config = ConfigDict(populate_by_name=True)

    state: str = Field(min_length=1, max_length=64)
    stage: Stage = "before"
    perspective: Perspective = "renter"
    is_parent: bool = Field(default=False, alias="isParent")
    receives_housing_aid: bool = Field(default=False, alias="receivesHousingAid")
    is_student: bool = Field(default=False, alias="isStudent")
    reviewing_for_someone_else: bool = Field(default=False, alias="reviewingForSomeoneElse")
    language: Language = "en"


class Document(BaseModel):
    """Normalised document produced by step 1 (Ingest)."""

    text: str
    pages: int = Field(ge=1)
    method: Literal["pdf_text", "docx", "plain_text"]
    quality_score: float = Field(ge=0.0, le=1.0)
    char_count: int = Field(ge=0)
    sections: list[str] = Field(default_factory=list)


class Plan(BaseModel):
    """Document classification and scan plan produced by step 2 (Plan)."""

    is_target_contract: bool
    detected_contract_type: str = ""
    user_jurisdiction: str | None = None
    detected_jurisdiction: str | None = None
    jurisdiction: str | None = None
    jurisdiction_mismatch: bool = False
    clause_types: list[str] = Field(default_factory=list)
    perspective: Perspective = "renter"
    language: Language = "en"
    suspected_prompt_injection: bool = False
    notes: str = ""


class Clause(BaseModel):
    """A single clause extracted verbatim from the document in step 3 (Extract)."""

    clause_type: str = Field(min_length=1)
    label: str = Field(min_length=1)
    value: str = Field(min_length=1)
    original_quote: str = Field(min_length=1)
    position: int | None = None


class StatutePassage(BaseModel):
    """A retrieved chunk of official statute text linked to a rule."""

    statute_ref: str = Field(min_length=1)
    citation: str = Field(min_length=1)
    subsection: str = ""
    content: str = Field(min_length=1)
    score: float = Field(ge=0.0, le=1.0)


class RetrievedRule(BaseModel):
    """A pack rule paired with its retrieval relevance score and statute passages."""

    rule: Rule
    score: float = Field(ge=0.0, le=1.0)
    statute_passages: list[StatutePassage] = Field(default_factory=list)


class Finding(BaseModel):
    """A potential issue identified, scored, checked, and optionally escalated."""

    clause: Clause
    retrieved_rules: list[RetrievedRule] = Field(default_factory=list)
    rule_id: str | None = None
    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    citation: str | None = None
    original_quote: str | None = None
    severity: Severity = "medium"
    severity_signal: float = Field(default=0.5, ge=0.0, le=1.0)
    confidence: float = Field(default=0.5, ge=0.0, le=1.0)
    confidence_label: ConfidenceLabel = "medium"
    verified: bool = False
    rule_verification: str | None = None
    approval_stage: ApprovalStage | None = None
    quotes: list[RuleQuote] = Field(default_factory=list)
    source_url: str | None = None
    plain_es: str | None = None
    full_es: str | None = None
    gaps: list[str] = Field(default_factory=list)
    escalated: bool = False
    escalation_reasons: list[str] = Field(default_factory=list)


class KeyTerm(BaseModel):
    """Key contract term formatted for the results page."""

    label: str
    value: str
    original_quote: str | None = None


class PotentialIssue(BaseModel):
    """Issue item formatted for the results page."""

    severity: Severity
    title: str
    explanation: str
    citation: str | None = None
    original_quote: str | None = None
    clause_type: str | None = None
    confidence: float | None = None
    escalated: bool = False
    rule_id: str | None = None
    rule_verification: str | None = None
    approval_stage: ApprovalStage | None = None
    verification_note: str | None = None
    quotes: list[RuleQuote] = Field(default_factory=list)
    source_url: str | None = None
    plain_es: str | None = None
    full_es: str | None = None
    gaps: list[str] = Field(default_factory=list)


class MissingProtection(BaseModel):
    """A missing protective term noted in the final output."""

    title: str
    explanation: str
    helps: Literal["renter", "landlord", "both"]


class MissingProtections(BaseModel):
    """Missing protections grouped by side."""

    renter: list[MissingProtection] = Field(default_factory=list)
    landlord: list[MissingProtection] = Field(default_factory=list)


class ParentConsideration(BaseModel):
    """Family-stability consideration included when intake.is_parent is true."""

    title: str
    explanation: str


class ScanStats(BaseModel):
    """Summary counters expected by the existing results page."""

    potential_issues: int = Field(ge=0)
    missing_protections: int = Field(ge=0)
    questions: int = Field(ge=0)


class ScanResult(BaseModel):
    """Final structured output of a complete eight-step pipeline run."""

    summary: str
    key_terms: list[KeyTerm]
    potential_issues: list[PotentialIssue]
    missing_protections: MissingProtections
    parent_considerations: list[ParentConsideration] | None = None
    questions: list[str]
    stats: ScanStats
    confidence: float = Field(ge=0.0, le=1.0)
    escalated: bool = False
    refused: bool = False
    refusal_reason: str | None = None
    rule_ids: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    disclaimer: str = ""


DecisionStage = Literal["extract", "analyse", "self_check"]
DecisionReason = Literal[
    "clause_extracted",
    "no_conflict_found",
    "blank_model_text",
    "model_said_compliant_or_omission",
    "title_reads_as_compliant_or_omission",
    "unconfirmed_rule_blocked",
    "finding_proposed",
    "quote_not_in_document",
    "checker_rejected",
    "checker_unusable_kept_unverified",
    "finding_verified",
]


class Decision(BaseModel):
    """One step in the life of a clause or finding, kept so a miss can be explained.

    Without this a missed issue looks the same whether the clause was never
    extracted, no flag was proposed, a filter removed it, or the second pass
    rejected it. It holds no lease text: clause type, rule id and a reason only.
    """

    stage: DecisionStage
    reason: DecisionReason
    clause_type: str | None = None
    rule_id: str | None = None
    kept: bool


class PipelineRunResult(BaseModel):
    """Combined scan result and step-by-step trace list returned by the runner."""

    result: ScanResult
    traces: list[TraceEntry] = Field(default_factory=list)
    decisions: list[Decision] = Field(default_factory=list)
