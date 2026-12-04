"""Offline tests for /v1/ask, retriever factory, Analyse statute passages, and retrieval evals."""

from __future__ import annotations

import logging
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from engine.app import create_app
from engine.llm import FakeLLM, LLMProviderError, LLMRateLimitError
from engine.packs import load_pack
from engine.pipeline import (
    AskRequest,
    Clause,
    Intake,
    Plan,
    RetrievedRule,
    StatutePassage,
    analyse_clauses,
    answer_question,
)
from engine.retrieval import (
    InMemoryRuleRetriever,
    PgVectorRuleRetriever,
    RuleRetriever,
    create_retriever,
)
from evals.retrieval.runner import recall_at_k, reciprocal_rank, run_retrieval_eval

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")


class _StubPassageRetriever(RuleRetriever):
    """Returns one California rule accompanied by a statute passage."""

    def retrieve(self, clause: Clause, jurisdiction: str | None) -> list[RetrievedRule]:
        rule = next(r for r in SAMPLE_PACK.active_rules_for("CA") if r.id == "us-lease.CA.006")
        passage = StatutePassage(
            statute_ref="CA/civ-1950.5",
            citation="Cal. Civ. Code § 1950.5",
            subsection="(c)",
            content="A landlord may not demand security in excess of one month's rent.",
            score=0.92,
        )
        return [RetrievedRule(rule=rule, score=0.95, statute_passages=[passage])]

    def retrieve_for_query(
        self,
        query: str,
        jurisdiction: str | None,
        *,
        top_k_rules: int = 5,
        top_k_passages: int = 5,
    ) -> tuple[list[RetrievedRule], list[StatutePassage]]:
        rules = self.retrieve(
            Clause(
                clause_type="deposit",
                label="Deposit",
                value="deposit",
                original_quote="security deposit",
            ),
            jurisdiction,
        )
        return rules, list(rules[0].statute_passages)


def test_create_retriever_switches_by_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert isinstance(create_retriever(SAMPLE_PACK), InMemoryRuleRetriever)

    monkeypatch.setenv("DATABASE_URL", "postgresql://ctl@127.0.0.1:5432/check_the_lease")
    assert isinstance(create_retriever(SAMPLE_PACK), PgVectorRuleRetriever)


def test_analyse_passes_statute_passages_and_rejects_unretrieved_citations(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CONFIRMED_ONLY", "false")
    clause = Clause(
        clause_type="deposit",
        label="Security Deposit",
        value="$9,600",
        original_quote="Tenant shall deposit $9,600 as a security deposit.",
    )
    llm = FakeLLM(
        [
            {
                "findings": [
                    {
                        "rule_id": "us-lease.CA.006",
                        "title": "High security deposit",
                        "explanation": "This clause may exceed the statutory limit.",
                        "citation": "Cal. Civ. Code § 1950.5",
                        "severity_signal": 0.9,
                    },
                    {
                        "rule_id": "us-lease.CA.002",
                        "title": "Unretrieved rule citation",
                        "explanation": "Should have citation stripped.",
                        "citation": "Cal. Civ. Code § 1954",
                        "severity_signal": 0.5,
                    },
                ]
            }
        ]
    )

    findings, _ = analyse_clauses(
        [clause],
        Plan(is_target_contract=True, jurisdiction="CA"),
        Intake(state="CA"),
        SAMPLE_PACK,
        _StubPassageRetriever(),
        llm,
    )
    # Prompt must include the retrieved statute passage text.
    sent_messages, _ = llm.calls[0]
    assert "one month's rent" in sent_messages[1].content
    assert findings[0].citation == "Cal. Civ. Code § 1950.5"
    # Even though CA.002 is real in CA, it was NOT retrieved for this clause.
    assert findings[1].citation is None
    assert findings[1].rule_id is None


def test_ask_grounds_citations_and_strips_hallucinations() -> None:
    llm = FakeLLM(
        [
            {
                "answer": (
                    "State law generally caps security deposits under Cal. Civ. Code § 1950.5."
                ),
                "citations": [
                    {
                        "rule_id": "us-lease.CA.006",
                        "citation": "Cal. Civ. Code § 1950.5",
                        "statute_ref": "CA/civ-1950.5",
                    },
                    {
                        "rule_id": "us-lease.CA.999",
                        "citation": "Cal. Civ. Code § 9999.99",
                        "statute_ref": "CA/civ-9999.99",
                    },
                ],
                "answered": True,
            }
        ]
    )
    res = answer_question(
        AskRequest(question="What is the security deposit limit in California?", state="CA"),
        SAMPLE_PACK,
        _StubPassageRetriever(),
        llm,
    )
    assert res.answered is True
    assert len(res.citations) == 1
    assert res.citations[0].citation == "Cal. Civ. Code § 1950.5"
    assert res.citations[0].statute_ref == "CA/civ-1950.5"


def test_ask_says_it_does_not_know_when_nothing_retrieved() -> None:
    llm = FakeLLM([{"answer": "Should not be called", "citations": [], "answered": True}])
    res = answer_question(
        AskRequest(question="What is the deposit limit?", state="Narnia"),
        SAMPLE_PACK,
        InMemoryRuleRetriever(SAMPLE_PACK),
        llm,
    )
    assert res.answered is False
    assert res.citations == []
    assert "do not have enough" in res.answer.lower()
    assert len(llm.calls) == 0


def test_post_v1_ask_endpoint_never_logs_question_text(
    caplog: pytest.LogCaptureFixture,
) -> None:
    secret_question = "Can my landlord keep my $4200 deposit at 742 Evergreen Terrace?"
    llm = FakeLLM(
        [
            {
                "answer": "State law generally requires deposit return within 21 days.",
                "citations": [
                    {"rule_id": "us-lease.CA.006", "citation": "Cal. Civ. Code § 1950.5"}
                ],
                "answered": True,
            }
        ]
    )
    client = TestClient(
        create_app(pack=SAMPLE_PACK, llm=llm, retriever=_StubPassageRetriever())
    )
    with caplog.at_level(logging.DEBUG):
        res = client.post(
            "/v1/ask",
            json={
                "question": secret_question,
                "state": "CA",
                "scan_result": {"summary": "Deposit is 3 months' rent."},
            },
        )

    assert res.status_code == 200
    body = res.json()
    assert body["answered"] is True
    assert len(body["citations"]) == 1
    assert secret_question not in caplog.text


def test_post_v1_ask_error_handling_hides_provider_details() -> None:
    client_429 = TestClient(
        create_app(
            pack=SAMPLE_PACK,
            llm=FakeLLM([LLMRateLimitError("429")]),
            retriever=_StubPassageRetriever(),
        )
    )
    res_429 = client_429.post("/v1/ask", json={"question": "Deposit rules?", "state": "CA"})
    assert res_429.status_code == 429
    assert res_429.json()["code"] == "RATE_LIMITED"

    client_err = TestClient(
        create_app(
            pack=SAMPLE_PACK,
            llm=FakeLLM(
                [LLMProviderError("failed", status_code=500, detail="secret-provider-msg")]
            ),
            retriever=_StubPassageRetriever(),
        )
    )
    res_err = client_err.post("/v1/ask", json={"question": "Deposit rules?", "state": "CA"})
    assert res_err.status_code == 502
    assert "secret-provider-msg" not in res_err.text


def test_retrieval_eval_metrics_and_starter_suite_offline(tmp_path: Path) -> None:
    assert recall_at_k(["A", "B"], ["A", "C", "B"], 3) == 1.0
    assert recall_at_k(["A", "B"], ["C", "D", "A"], 3) == 0.5
    assert reciprocal_rank(["A", "B"], ["C", "B", "A"]) == 0.5
    assert reciprocal_rank(["A"], ["C", "D"]) == 0.0

    report = run_retrieval_eval(
        REPO_ROOT / "evals" / "retrieval" / "california-starter.yaml",
        pack=SAMPLE_PACK,
        retriever=InMemoryRuleRetriever(SAMPLE_PACK),
        results_dir=tmp_path,
    )
    assert report.starter is True
    assert report.case_count == 10
    assert 0.0 <= report.recall_at_3 <= 1.0
    assert 0.0 <= report.recall_at_5 <= 1.0
    assert 0.0 <= report.mrr <= 1.0
    assert (tmp_path / "retrieval-california-starter.json").is_file()
