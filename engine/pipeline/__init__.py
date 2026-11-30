"""Eight-step contract analysis pipeline and runner."""

from engine.pipeline.analyse import analyse_clauses
from engine.pipeline.ask import AskCitation, AskRequest, AskResponse, answer_question
from engine.pipeline.citations import (
    GroundingReport,
    citation_forms,
    ground_analysis,
    is_known_citation,
    known_citations,
    known_citations_from_rules,
    normalise_citation,
    quote_appears_in_lease,
)
from engine.pipeline.errors import IngestError, PipelineError, StepValidationError
from engine.pipeline.escalate import escalate_findings
from engine.pipeline.extract import extract_clauses
from engine.pipeline.ingest import ingest
from engine.pipeline.models import (
    Clause,
    Document,
    Finding,
    Intake,
    KeyTerm,
    MissingProtection,
    MissingProtections,
    ParentConsideration,
    PipelineRunResult,
    Plan,
    PotentialIssue,
    RetrievedRule,
    ScanResult,
    ScanStats,
    StatutePassage,
)
from engine.pipeline.output import build_output
from engine.pipeline.plan import plan_scan
from engine.pipeline.runner import run_pipeline
from engine.pipeline.score import score_findings
from engine.pipeline.self_check import self_check_findings

__all__ = [
    "AskCitation",
    "AskRequest",
    "AskResponse",
    "Clause",
    "Document",
    "Finding",
    "GroundingReport",
    "IngestError",
    "Intake",
    "KeyTerm",
    "MissingProtection",
    "MissingProtections",
    "ParentConsideration",
    "PipelineError",
    "PipelineRunResult",
    "Plan",
    "PotentialIssue",
    "RetrievedRule",
    "ScanResult",
    "ScanStats",
    "StatutePassage",
    "StepValidationError",
    "analyse_clauses",
    "answer_question",
    "build_output",
    "citation_forms",
    "escalate_findings",
    "extract_clauses",
    "ground_analysis",
    "ingest",
    "is_known_citation",
    "known_citations",
    "known_citations_from_rules",
    "normalise_citation",
    "plan_scan",
    "quote_appears_in_lease",
    "run_pipeline",
    "score_findings",
    "self_check_findings",
]
