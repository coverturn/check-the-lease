"""A missed issue must be explainable: where in the pipeline was it lost?"""

from __future__ import annotations

from pathlib import Path

from engine.llm import FakeLLM
from engine.packs import load_pack
from engine.pipeline import Intake, run_pipeline
from engine.pipeline.models import Decision
from evals.scoring import explain_miss

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")
SAMPLE_LEASE_BYTES = (REPO_ROOT / "frontend" / "public" / "sample-lease.pdf").read_bytes()
DEPOSIT_QUOTE = (
    "Upon execution of this Lease, Tenant shall deposit with Landlord the sum of "
    "NINE THOUSAND SIX HUNDRED DOLLARS ($9,600.00)"
)


def _llm(*, analyse: dict[str, object], self_check: dict[str, object]) -> FakeLLM:
    def handler(messages: list[object], schema: dict[str, object] | None) -> dict[str, object]:
        props = set((schema or {}).get("properties", {}))  # type: ignore[arg-type]
        if "is_target_contract" in props:
            return {
                "is_target_contract": True,
                "detected_contract_type": "residential lease",
                "detected_jurisdiction": "CA",
                "clause_types": ["deposit"],
                "suspected_prompt_injection": False,
            }
        if "clauses" in props:
            return {
                "clauses": [
                    {
                        "clause_type": "deposit",
                        "label": "Security Deposit",
                        "value": "$9,600",
                        "original_quote": DEPOSIT_QUOTE,
                    }
                ],
                "key_terms": [],
                "suspected_prompt_injection": False,
            }
        if "findings" in props:
            return analyse
        if "supported" in props:
            return self_check
        return {
            "summary": "Summary.",
            "missing_protections": {"renter": [], "landlord": []},
            "questions_to_ask": [],
            "parent_considerations": [],
        }

    return FakeLLM(handler=handler)


_FLAG = {
    "findings": [
        {
            "rule_id": "us-lease.CA.006",
            "title": "Deposit exceeds the cap",
            "explanation": "Three months is more than the cap.",
            "severity_signal": 0.9,
            "conflicts_with_rule": True,
            "is_omission_only": False,
        }
    ]
}
_AGREE = {"supported": True, "conflicts_with_rule": True, "is_omission_only": False}
_REJECT = {"supported": False, "conflicts_with_rule": False, "is_omission_only": False}


def _run(analyse: dict[str, object], self_check: dict[str, object]) -> list[Decision]:
    result = run_pipeline(
        SAMPLE_LEASE_BYTES,
        Intake(state="CA"),
        SAMPLE_PACK,
        _llm(analyse=analyse, self_check=self_check),
        max_concurrency=1,
    )
    return result.decisions


def _reasons(decisions: list[Decision]) -> list[tuple[str, str]]:
    return [(d.stage, d.reason) for d in decisions]


class TestTheRunRecordsWhatHappened:
    def test_a_flag_that_survives(self) -> None:
        reasons = _reasons(_run(_FLAG, _AGREE))
        assert ("extract", "clause_extracted") in reasons
        assert ("analyse", "finding_proposed") in reasons
        assert ("self_check", "finding_verified") in reasons

    def test_a_flag_the_second_pass_rejects(self) -> None:
        reasons = _reasons(_run(_FLAG, _REJECT))
        assert ("analyse", "finding_proposed") in reasons
        assert ("self_check", "checker_rejected") in reasons

    def test_no_flag_proposed(self) -> None:
        assert ("analyse", "no_conflict_found") in _reasons(_run({"findings": []}, _AGREE))

    def test_a_flag_filtered_as_compliant(self) -> None:
        compliant = {"findings": [{**_FLAG["findings"][0], "conflicts_with_rule": False}]}
        reasons = _reasons(_run(compliant, _AGREE))
        assert ("analyse", "model_said_compliant_or_omission") in reasons

    def test_the_log_holds_no_lease_text(self) -> None:
        dumped = " ".join(d.model_dump_json() for d in _run(_FLAG, _AGREE))
        assert "9,600" not in dumped
        assert "Tenant shall" not in dumped


class TestAMissIsExplained:
    def test_never_extracted(self) -> None:
        lost_at, _ = explain_miss("entry", ["us-lease.CA.002"], _run(_FLAG, _AGREE))
        assert lost_at == "extract"

    def test_read_but_no_flag(self) -> None:
        lost_at, _ = explain_miss("deposit", ["us-lease.CA.006"], _run({"findings": []}, _AGREE))
        assert lost_at == "analyse"

    def test_proposed_then_rejected(self) -> None:
        lost_at, _ = explain_miss("deposit", ["us-lease.CA.006"], _run(_FLAG, _REJECT))
        assert lost_at == "self_check"

    def test_survived_but_did_not_match_the_answer_key(self) -> None:
        lost_at, _ = explain_miss("deposit", ["us-lease.CA.003"], _run(_FLAG, _AGREE))
        assert lost_at == "matching"

    def test_no_log_is_reported_as_unknown_not_guessed(self) -> None:
        lost_at, _ = explain_miss("deposit", ["us-lease.CA.006"], [])
        assert lost_at == "unknown"
