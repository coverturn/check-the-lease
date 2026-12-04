"""A rule nobody has checked against the law must say so, everywhere it is used."""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from engine.packs import PackLoadError, load_pack
from engine.packs.schema import Rule, RuleVerification
from engine.pipeline.escalate import UNCHECKED_RULE_REASON, escalate_findings
from engine.pipeline.models import Clause, Document, Finding, Plan, RetrievedRule
from engine.pipeline.score import score_findings

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_DIR = REPO_ROOT / "packs" / "sample"
SAMPLE_PACK = load_pack(SAMPLE_DIR)


def _rule(rule_id: str) -> Rule:
    return next(r for r in SAMPLE_PACK.rules_for("CA") if r.id == rule_id)


def _finding(rule: Rule) -> Finding:
    clause = Clause(
        clause_type=rule.clause_types[0] if rule.clause_types else "other",
        label="Clause",
        value="value",
        original_quote="Tenant shall deposit $9,600 as a security deposit.",
    )
    return Finding(
        clause=clause,
        retrieved_rules=[RetrievedRule(rule=rule, score=1.0)],
        rule_id=rule.id,
        title="A flag",
        explanation="Why it was flagged.",
        citation=rule.citation,
        original_quote=clause.original_quote,
        severity_signal=0.85,
        verified=True,
    )


class TestDefaultIsUnverified:
    def test_a_rule_with_no_record_is_unverified(self) -> None:
        rule = Rule(id="x.1", text="Some rule.")
        assert rule.verification.status == "unverified"
        assert rule.verification.is_checked is False

    def test_sample_pack_statuses(self) -> None:
        statuses = {r.id[-3:]: r.verification.status for r in SAMPLE_PACK.rules_for("CA")}
        assert statuses["001"] == "superseded"
        assert statuses["006"] == "corrected"
        # No statute text collected yet, or not checked section by section.
        assert statuses["004"] == statuses["007"] == statuses["008"] == "unverified"
        assert statuses["002"] == statuses["003"] == statuses["010"] == "verified"


class TestQuotesAreRealNotClaimed:
    def test_every_recorded_quote_appears_word_for_word_in_the_statute(self) -> None:
        checked = [r for r in SAMPLE_PACK.rules_for("CA") if r.verification.is_checked]
        assert checked, "expected checked rules in the sample pack"
        for rule in checked:
            quote = rule.verification.quote
            assert quote, f"{rule.id} is marked checked without a supporting quote"
            texts = [SAMPLE_PACK.statutes[ref].text for ref in rule.statute_refs]
            assert any(quote in text for text in texts), (
                f"{rule.id}: recorded quote is not in its statute text"
            )

    def test_checked_without_a_source_is_refused(self, tmp_path: Path) -> None:
        pack_dir = _copy_sample(tmp_path)
        (pack_dir / "verification.yaml").write_text(
            yaml.safe_dump({"rules": {"us-lease.CA.002": {"status": "verified"}}})
        )
        with pytest.raises(PackLoadError, match="without a source_url"):
            load_pack(pack_dir)

    def test_record_for_an_unknown_rule_is_refused(self, tmp_path: Path) -> None:
        pack_dir = _copy_sample(tmp_path)
        (pack_dir / "verification.yaml").write_text(
            yaml.safe_dump({"rules": {"us-lease.CA.999": {"status": "unverified"}}})
        )
        with pytest.raises(PackLoadError, match="unknown rules"):
            load_pack(pack_dir)

    def test_pack_without_the_file_loads_with_everything_unverified(self, tmp_path: Path) -> None:
        pack_dir = _copy_sample(tmp_path)
        (pack_dir / "verification.yaml").unlink()
        pack = load_pack(pack_dir)
        assert {r.verification.status for r in pack.rules_for("CA")} == {"unverified"}


class TestUncheckedRulesCannotLookSure:
    def test_finding_on_an_unchecked_rule_never_scores_high(self) -> None:
        scored = score_findings([_finding(_rule("us-lease.CA.004"))], SAMPLE_PACK)[0]
        assert scored.rule_verification == "unverified"
        assert scored.confidence < SAMPLE_PACK.config.scoring.confidence_high_min
        assert scored.confidence_label != "high"

    def test_same_evidence_on_a_checked_rule_can_score_high(self) -> None:
        scored = score_findings([_finding(_rule("us-lease.CA.006"))], SAMPLE_PACK)[0]
        assert scored.rule_verification == "corrected"
        assert scored.confidence_label == "high"

    def test_unchecked_rule_adds_a_plain_escalation_reason(self) -> None:
        scored = score_findings([_finding(_rule("us-lease.CA.004"))], SAMPLE_PACK)
        plan = Plan(is_target_contract=True, jurisdiction="CA")
        document = Document(
            text="x" * 5000, pages=1, method="plain_text", quality_score=1.0, char_count=5000
        )
        escalated, _ = escalate_findings(scored, plan, document, SAMPLE_PACK, clause_count=1)
        assert escalated[0].escalated is True
        assert UNCHECKED_RULE_REASON in escalated[0].escalation_reasons

    def test_checked_rule_does_not_get_that_reason(self) -> None:
        scored = score_findings([_finding(_rule("us-lease.CA.003"))], SAMPLE_PACK)
        plan = Plan(is_target_contract=True, jurisdiction="CA")
        document = Document(
            text="x" * 5000, pages=1, method="plain_text", quality_score=1.0, char_count=5000
        )
        escalated, _ = escalate_findings(scored, plan, document, SAMPLE_PACK, clause_count=1)
        assert UNCHECKED_RULE_REASON not in escalated[0].escalation_reasons


def test_verification_model_rejects_unknown_status() -> None:
    with pytest.raises(ValueError):
        RuleVerification.model_validate({"status": "probably fine"})


def _copy_sample(tmp_path: Path) -> Path:
    import shutil

    target = tmp_path / "pack"
    shutil.copytree(SAMPLE_DIR, target)
    return target


class TestTemplateRulesAreMarked:
    def test_sentences_copied_across_jurisdictions_are_found(self) -> None:
        from scripts.migrate_rules import TEMPLATE_MIN_JURISDICTIONS, find_template_texts

        copied = "The tenant may repair and deduct under state law."
        states = {
            code: {"name": code, "rights": [{"text": copied}, {"text": f"Only in {code}."}]}
            for code in ["AA", "BB", "CC", "DD", "EE"]
        }
        templates = find_template_texts(states)
        assert TEMPLATE_MIN_JURISDICTIONS == 5
        assert templates == {copied: ["AA", "BB", "CC", "DD", "EE"]}

    def test_four_jurisdictions_is_not_enough(self) -> None:
        from scripts.migrate_rules import find_template_texts

        states = {c: {"name": c, "rights": [{"text": "Same."}]} for c in ["AA", "BB", "CC", "DD"]}
        assert find_template_texts(states) == {}

    def test_sample_pack_marks_its_two_template_rules(self) -> None:
        templated = {r.id[-3:] for r in SAMPLE_PACK.rules_for("CA") if r.template}
        assert templated == {"008", "011"}

    def test_a_template_rule_is_not_checked_just_because_it_is_common(self) -> None:
        rule = _rule("us-lease.CA.008")
        assert rule.template is True
        assert rule.verification.is_checked is False
