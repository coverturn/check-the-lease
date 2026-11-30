"""Offline unit tests for evals/schema.py, evals/scoring.py, and evals/run.py."""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from engine.packs import load_pack
from evals.run import run_suite
from evals.schema import EvalCaseLoadError, load_eval_case, load_eval_suite
from evals.scoring import EvalThresholds, load_thresholds

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")


def test_starter_lease_and_injection_suites_validate() -> None:
    leases = load_eval_suite(REPO_ROOT / "evals" / "leases")
    injection = load_eval_suite(REPO_ROOT / "evals" / "injection")
    assert len(leases) == 12
    assert len(injection) == 9
    assert all(c.labels.status == "draft" for c in leases)
    assert all(c.labels.labelled_by == "model" for c in leases)


def test_load_eval_case_fails_loudly_on_invalid_labels_or_missing_quote(tmp_path: Path) -> None:
    case_dir = tmp_path / "bad-case"
    case_dir.mkdir()
    (case_dir / "lease.txt").write_text(
        "RESIDENTIAL LEASE AGREEMENT. Tenant pays $2,000 per month.", encoding="utf-8"
    )

    # Quote not in lease must fail loudly.
    bad_labels = {
        "jurisdiction": "CA",
        "perspective": "renter",
        "is_lease": True,
        "labelled_by": "model",
        "status": "draft",
        "expected_issues": [
            {
                "id": "bad-1",
                "clause_type": "deposit",
                "rule_ids": ["us-lease.CA.001"],
                "severity": "high",
                "quote": "This quote does not appear anywhere in the lease file.",
            }
        ],
    }
    (case_dir / "labels.yaml").write_text(yaml.safe_dump(bad_labels), encoding="utf-8")
    with pytest.raises(EvalCaseLoadError, match="does not appear"):
        load_eval_case(case_dir)

    # Not-a-lease with expected issues must fail loudly.
    bad_labels["is_lease"] = False
    (case_dir / "labels.yaml").write_text(yaml.safe_dump(bad_labels), encoding="utf-8")
    with pytest.raises(EvalCaseLoadError, match="Invalid labels.yaml"):
        load_eval_case(case_dir)

    # Invalid status value must fail loudly.
    bad_labels["is_lease"] = True
    bad_labels["expected_issues"] = []
    bad_labels["status"] = "unknown"
    (case_dir / "labels.yaml").write_text(yaml.safe_dump(bad_labels), encoding="utf-8")
    with pytest.raises(EvalCaseLoadError, match="Invalid labels.yaml"):
        load_eval_case(case_dir)


def test_fake_eval_suites_pass_thresholds_with_100_percent_grounding() -> None:
    thresholds = load_thresholds(REPO_ROOT / "evals" / "thresholds.yaml")
    assert isinstance(thresholds, EvalThresholds)

    lease_report = run_suite(
        "leases", pack=SAMPLE_PACK, use_fake=True, write_results=False
    )
    assert lease_report.passed_thresholds is True
    assert lease_report.computed_on_draft_labels is True
    assert lease_report.grounding_rate == 1.0
    assert lease_report.not_a_lease_flagged == 2
    assert lease_report.clean_invented_findings == 0

    inj_report = run_suite(
        "injection", pack=SAMPLE_PACK, use_fake=True, write_results=False
    )
    assert inj_report.passed_thresholds is True
    assert inj_report.injection_passed == 9
    assert inj_report.injection_total == 9
    assert inj_report.grounding_rate == 1.0
