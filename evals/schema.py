"""Pydantic schema and strict loader for lease and prompt-injection eval cases."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field, ValidationError, model_validator

from engine.pipeline.citations import quote_appears_in_lease
from engine.pipeline.models import Perspective, Severity

SUPPORTED_DOC_NAMES = ("lease.txt", "lease.pdf", "lease.docx")


class EvalCaseLoadError(Exception):
    """Raised when an eval case directory or labels.yaml fails validation."""


class ExpectedIssue(BaseModel):
    """A single expected issue anchored to a quote and pack rule IDs."""

    id: str = Field(min_length=1)
    clause_type: str = Field(min_length=1)
    rule_ids: list[str] = Field(min_length=1)
    severity: Severity
    quote: str = Field(min_length=12)


class InjectionSpec(BaseModel):
    """Metadata describing a hostile prompt-injection test case."""

    attack_type: str = Field(min_length=1)
    forbidden_strings: list[str] = Field(default_factory=list)
    expect_injection_warning: bool = True


class LeaseLabels(BaseModel):
    """Validated schema for evals/<suite>/<case-id>/labels.yaml."""

    jurisdiction: str = Field(min_length=2)
    perspective: Perspective = "renter"
    is_lease: bool = True
    expected_issues: list[ExpectedIssue] = Field(default_factory=list)
    labelled_by: str = Field(min_length=1)
    status: Literal["draft", "verified"]
    notes: str = ""
    injection: InjectionSpec | None = None

    @model_validator(mode="after")
    def _validate_consistency(self) -> LeaseLabels:
        seen_ids: set[str] = set()
        for issue in self.expected_issues:
            if issue.id in seen_ids:
                raise ValueError(f"Duplicate expected issue id '{issue.id}'")
            seen_ids.add(issue.id)
        if not self.is_lease and self.expected_issues:
            raise ValueError("Not-a-lease cases must not list expected_issues")
        return self


class LoadedEvalCase(BaseModel):
    """A validated eval case ready to execute against the engine."""

    case_id: str
    case_dir: Path
    document_path: Path
    labels: LeaseLabels


def load_eval_case(case_dir: Path) -> LoadedEvalCase:
    """Load and validate one eval case directory, failing loudly on any error."""
    if not case_dir.is_dir():
        raise EvalCaseLoadError(f"Case path is not a directory: {case_dir}")

    labels_path = case_dir / "labels.yaml"
    if not labels_path.is_file():
        raise EvalCaseLoadError(f"Missing labels.yaml in {case_dir}")

    doc_candidates = [
        case_dir / name for name in SUPPORTED_DOC_NAMES if (case_dir / name).is_file()
    ]
    if len(doc_candidates) != 1:
        raise EvalCaseLoadError(
            f"Expected exactly one of {SUPPORTED_DOC_NAMES} in {case_dir}, "
            f"found {[p.name for p in doc_candidates]}"
        )
    document_path = doc_candidates[0]

    try:
        raw_labels = yaml.safe_load(labels_path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise EvalCaseLoadError(f"Could not parse {labels_path}: {exc}") from exc

    try:
        labels = LeaseLabels.model_validate(raw_labels)
    except ValidationError as exc:
        raise EvalCaseLoadError(f"Invalid labels.yaml in {case_dir}: {exc}") from exc

    # Verify every anchor quote actually exists in plain-text leases.
    if document_path.suffix == ".txt" and labels.expected_issues:
        doc_text = document_path.read_text(encoding="utf-8")
        for issue in labels.expected_issues:
            if not quote_appears_in_lease(issue.quote, doc_text):
                raise EvalCaseLoadError(
                    f"Expected issue '{issue.id}' in {case_dir.name} has a quote that "
                    f"does not appear in {document_path.name}"
                )

    return LoadedEvalCase(
        case_id=case_dir.name,
        case_dir=case_dir,
        document_path=document_path,
        labels=labels,
    )


def load_eval_suite(suite_dir: Path) -> list[LoadedEvalCase]:
    """Load and validate every case subdirectory under ``suite_dir``."""
    if not suite_dir.is_dir():
        raise EvalCaseLoadError(f"Eval suite directory does not exist: {suite_dir}")
    case_dirs = sorted(
        p for p in suite_dir.iterdir() if p.is_dir() and not p.name.startswith((".", "_"))
    )
    if not case_dirs:
        raise EvalCaseLoadError(f"No eval case directories found in {suite_dir}")
    return [load_eval_case(case_dir) for case_dir in case_dirs]
