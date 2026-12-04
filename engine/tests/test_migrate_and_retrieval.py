"""Offline unit tests for the rule migration script and in-memory retriever."""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from engine.llm import FakeLLM
from engine.packs import Pack, PackConfig, Rule, ScoringThresholds, load_pack
from engine.pipeline import Clause
from engine.retrieval import InMemoryRuleRetriever
from scripts.migrate_rules import apply_corrections, load_corrections, migrate

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_migrate_preserves_counts_and_caches_clause_types(tmp_path: Path) -> None:
    full_dir = tmp_path / "full"
    sample_dir = tmp_path / "sample"
    review_csv = tmp_path / "review" / "clause-types.csv"

    fake_llm = FakeLLM(handler=lambda _msgs, _schema: {"clause_types": ["deposit"]})
    total_rules, total_jurisdictions, cited_rules = migrate(
        source_path=REPO_ROOT / "worker" / "data" / "state-previews.json",
        full_dir=full_dir,
        sample_dir=sample_dir,
        review_csv=review_csv,
        llm=fake_llm,
    )

    assert (total_rules, total_jurisdictions, cited_rules) == (527, 56, 526)
    assert len(fake_llm.calls) == 527
    assert review_csv.is_file()

    # Second run must reuse review/clause-types.csv and make zero additional LLM calls.
    calls_before = len(fake_llm.calls)
    migrate(
        source_path=REPO_ROOT / "worker" / "data" / "state-previews.json",
        full_dir=full_dir,
        sample_dir=sample_dir,
        review_csv=review_csv,
        llm=fake_llm,
    )
    assert len(fake_llm.calls) == calls_before

    sample_pack = load_pack(sample_dir)
    assert list(sample_pack.rules) == ["CA"]
    assert sample_pack.rules["CA"][0].id == "us-lease.CA.001"
    assert sample_pack.rules["CA"][0].clause_types == ["deposit"]
    assert sample_pack.rules["CA"][0].statute_refs == []
    # Correction for CA.006 must be applied automatically.
    ca006 = next(r for r in sample_pack.rules["CA"] if r.id == "us-lease.CA.006")
    assert ca006.citation == "Cal. Civ. Code § 1950.5"


def test_corrections_fail_loudly_when_old_value_does_not_match(tmp_path: Path) -> None:
    bad_corrections = tmp_path / "corrections.yaml"
    bad_corrections.write_text(
        yaml.safe_dump(
            {
                "corrections": {
                    "us-lease.CA.006": [
                        {
                            "field": "citation",
                            "old_value": "Cal. Civ. Code § WRONG",
                            "new_value": "Cal. Civ. Code § 1950.5",
                            "reason": "Test mismatch",
                            "evidence": "test",
                            "date": "2026-11-30",
                        }
                    ]
                }
            }
        ),
        encoding="utf-8",
    )
    loaded = load_corrections(bad_corrections)
    rules_by_code = {
        "CA": [{"id": "us-lease.CA.006", "citation": "Cal. Civ. Code § 1940.5(g)"}]
    }
    with pytest.raises(ValueError, match="Correction mismatch"):
        apply_corrections(rules_by_code, loaded)


def test_in_memory_retriever_filters_by_jurisdiction_and_clause_type(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CONFIRMED_ONLY", "false")
    scoring = ScoringThresholds(
        confidence_high_min=0.8,
        confidence_medium_min=0.5,
        low_confidence_escalate_below=0.5,
        base_confidence=0.5,
        retrieval_weight=0.2,
        citation_bonus=0.15,
        quote_bonus=0.15,
        severity_high_min=0.75,
        severity_medium_min=0.4,
        min_document_chars=200,
    )
    pack = Pack(
        config=PackConfig(
            id="test",
            name="Test",
            contract_type="residential lease",
            jurisdictions={"CA": "California", "TX": "Texas"},
            clause_types=["deposit", "entry", "other"],
            required_disclaimers={"en": "Info only."},
            output_languages=["en"],
            scoring=scoring,
        ),
        rules={
            "CA": [
                Rule(id="CA.1", text="Deposit cap", citation="Cal § 1", clause_types=["deposit"]),
                Rule(id="CA.2", text="Entry notice", citation="Cal § 2", clause_types=["entry"]),
                Rule(id="CA.3", text="Unclassified rule", citation="Cal § 3", clause_types=[]),
            ],
            "TX": [
                Rule(id="TX.1", text="Texas deposit", citation="Tex § 1", clause_types=["deposit"]),
            ],
        },
    )
    retriever = InMemoryRuleRetriever(pack)
    clause = Clause(
        clause_type="deposit",
        label="Security Deposit",
        value="$9,600",
        original_quote="Tenant shall deposit $9,600 as a security deposit.",
    )

    ca_matches = retriever.retrieve(clause, "CA")
    assert [m.rule.id for m in ca_matches] == ["CA.1", "CA.3"]
    assert ca_matches[0].score == 1.0
    assert ca_matches[1].score == 0.5

    assert retriever.retrieve(clause, "Narnia") == []
