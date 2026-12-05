"""Ported unit tests for engine.pipeline.citations.

Ports every test case from ``worker/__tests__/citations.test.ts`` and verifies
the production fixture ``worker/__tests__/fixtures/california-analysis.json``.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest

from engine.packs import Pack, PackConfig, Rule, ScoringThresholds, load_pack
from engine.pipeline.citations import (
    GroundingReport,
    citation_forms,
    ground_analysis,
    is_known_citation,
    known_citations,
    normalise_citation,
    quote_appears_in_lease,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")
FIXTURE_PATH = REPO_ROOT / "worker" / "__tests__" / "fixtures" / "california-analysis.json"

REAL_CITATIONS = [r.citation for r in SAMPLE_PACK.rules_for("CA") if r.citation]
REAL = REAL_CITATIONS[0]

LEASE = (
    "The Tenant shall pay a late fee of $250 if rent is received after the 3rd day of the month. "
    "Landlord may enter the premises at any time without notice."
)


def _pack_with_texas() -> Pack:
    """Build a small two-state pack (CA + TX) to test cross-state citation rejection."""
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
    config = PackConfig(
        id="us-lease",
        name="US Residential Lease",
        contract_type="residential lease",
        jurisdictions={"CA": "California", "TX": "Texas"},
        clause_types=["deposit", "entry", "other"],
        required_disclaimers={"en": "Legal information only."},
        output_languages=["en"],
        scoring=scoring,
    )
    tx_rules = [
        Rule(
            id="us-lease.TX.001",
            text="Security deposit must be returned within 30 days.",
            citation="Tex. Prop. Code § 92.103",
        )
    ]
    return Pack(
        config=config,
        rules={"CA": SAMPLE_PACK.rules_for("CA"), "TX": tx_rules},
    )


def _analysis_with(
    issues: list[dict[str, Any]],
    key_terms: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    return {
        "key_terms": key_terms if key_terms is not None else [],
        "potential_issues": issues,
        "missing_protections": {"renter": [], "landlord": []},
        "questions": [],
        "stats": {"potential_issues": len(issues), "missing_protections": 0, "questions": 0},
    }


class TestNormaliseCitation:
    def test_ignores_case_spacing_brackets_and_trailing_punctuation(self) -> None:
        assert normalise_citation("Cal. Civ. Code §1950.5") == normalise_citation(
            "cal. civ. code §  1950.5."
        )
        assert normalise_citation("(Cal. Civ. Code § 1950.5)") == normalise_citation(
            "Cal. Civ. Code § 1950.5"
        )


class TestCitationForms:
    def test_indexes_each_statute_of_a_joined_citation_on_its_own(self) -> None:
        forms = citation_forms("Cal. Civ. Code \u00a7 1942; Cal. Civ. Proc. Code \u00a7 1174.2")
        assert normalise_citation("Cal. Civ. Code \u00a7 1942") in forms
        assert normalise_citation("Cal. Civ. Proc. Code \u00a7 1174.2") in forms

    def test_expands_a_section_list_into_single_sections(self) -> None:
        forms = citation_forms("Cal. Civ. Code \u00a7\u00a7 827, 1946, 1946.2")
        assert normalise_citation("Cal. Civ. Code \u00a7 827") in forms
        assert normalise_citation("Cal. Civ. Code \u00a7 1946.2") in forms
        assert normalise_citation("Cal. Civ. Code \u00a7\u00a7 827, 1946, 1946.2") in forms


class TestKnownCitations:
    def test_returns_statutes_on_file_for_a_state(self) -> None:
        assert len(known_citations("CA", SAMPLE_PACK)) > 0
        assert known_citations("California", SAMPLE_PACK) == known_citations("CA", SAMPLE_PACK)

    def test_returns_nothing_for_a_state_not_on_file(self) -> None:
        assert len(known_citations("Narnia", SAMPLE_PACK)) == 0
        assert len(known_citations(None, SAMPLE_PACK)) == 0


class TestIsKnownCitation:
    known = known_citations("CA", SAMPLE_PACK)

    def test_accepts_statute_from_dataset_however_formatted(self) -> None:
        assert is_known_citation(REAL, self.known) is True
        assert is_known_citation(f"({REAL.upper()}).", self.known) is True

    def test_accepts_two_real_statutes_joined_in_one_string(self) -> None:
        two = next((c for c in REAL_CITATIONS if c != REAL), None)
        assert two is not None
        assert is_known_citation(f"{REAL}; {two}", self.known) is True
        assert is_known_citation(f"{REAL} and {two}", self.known) is True

    def test_accepts_real_statute_cited_down_to_a_subsection(self) -> None:
        assert is_known_citation(f"{REAL}(g)(1)", self.known) is True
        assert is_known_citation(f"{REAL} (b)", self.known) is True

    def test_does_not_treat_longer_section_number_as_subsection(self) -> None:
        assert is_known_citation(f"{REAL}99", self.known) is False
        assert is_known_citation(f"{REAL} of the Imaginary Tenant Act", self.known) is False

    def test_rejects_invented_statute_empty_string_and_real_joined_to_fake(self) -> None:
        assert is_known_citation("Cal. Civ. Code § 9999.99", self.known) is False
        assert is_known_citation("", self.known) is False
        assert is_known_citation(f"{REAL}; Cal. Civ. Code § 9999.99", self.known) is False

    def test_rejects_real_statute_from_a_different_state(self) -> None:
        texas = known_citations("TX", _pack_with_texas())
        assert is_known_citation(REAL, texas) is False


class TestQuoteAppearsInLease:
    def test_finds_quote_despite_case_whitespace_and_smart_quotes(self) -> None:
        assert quote_appears_in_lease("late fee of $250 if rent is received", LEASE) is True
        smart_quote = "\u201cLANDLORD may enter   the premises at any time\u201d"
        assert quote_appears_in_lease(smart_quote, LEASE) is True

    def test_accepts_two_real_passages_joined_with_ellipsis(self) -> None:
        assert (
            quote_appears_in_lease(
                "late fee of $250 ... Landlord may enter the premises", LEASE
            )
            is True
        )
        assert quote_appears_in_lease("late fee of $250\u2026without notice.", LEASE) is True

    def test_rejects_ellipsis_quote_when_one_passage_not_in_lease(self) -> None:
        assert (
            quote_appears_in_lease("late fee of $250 ... Tenant waives a jury trial", LEASE)
            is False
        )

    def test_rejects_quote_the_lease_does_not_contain(self) -> None:
        assert quote_appears_in_lease("Tenant waives all rights to a jury trial", LEASE) is False

    def test_rejects_fragments_too_short_to_prove_anything(self) -> None:
        assert quote_appears_in_lease("the", LEASE) is False


class TestGroundAnalysis:
    def test_keeps_verified_citations_and_quotes_untouched(self) -> None:
        data = _analysis_with(
            [
                {
                    "severity": "high",
                    "title": "Late fee",
                    "explanation": "This clause may be high.",
                    "citation": REAL,
                    "original_quote": "late fee of $250 if rent is received",
                }
            ]
        )
        analysis, report = ground_analysis(data, "CA", LEASE, SAMPLE_PACK)
        assert analysis["potential_issues"][0]["citation"] == REAL
        assert "original_quote" in analysis["potential_issues"][0]
        assert report == GroundingReport(
            citations_kept=1, citations_removed=0, quotes_kept=1, quotes_removed=0
        )

    def test_removes_invented_citation_but_keeps_plain_english_point(self) -> None:
        data = _analysis_with(
            [
                {
                    "severity": "medium",
                    "title": "Entry",
                    "explanation": "State law generally requires notice.",
                    "citation": "Cal. Civ. Code § 9999.99",
                }
            ]
        )
        analysis, report = ground_analysis(data, "CA", LEASE, SAMPLE_PACK)
        assert "citation" not in analysis["potential_issues"][0]
        assert analysis["potential_issues"][0]["title"] == "Entry"
        assert (
            analysis["potential_issues"][0]["explanation"]
            == "State law generally requires notice."
        )
        assert report.citations_removed == 1

    def test_removes_every_citation_when_state_not_on_file(self) -> None:
        data = _analysis_with(
            [{"severity": "low", "title": "Deposit", "explanation": "May apply.", "citation": REAL}]
        )
        analysis, report = ground_analysis(data, "Narnia", LEASE, SAMPLE_PACK)
        assert "citation" not in analysis["potential_issues"][0]
        assert report.citations_removed == 1

    def test_removes_quote_not_in_lease_on_issues_and_key_terms_alike(self) -> None:
        data = _analysis_with(
            [
                {
                    "severity": "high",
                    "title": "Jury waiver",
                    "explanation": "May be unenforceable.",
                    "original_quote": "Tenant waives all rights to a jury trial",
                }
            ],
            [
                {
                    "label": "Rent",
                    "value": "$900/month",
                    "original_quote": "Rent shall be nine hundred dollars",
                }
            ],
        )
        analysis, report = ground_analysis(data, "CA", LEASE, SAMPLE_PACK)
        assert "original_quote" not in analysis["potential_issues"][0]
        assert "original_quote" not in analysis["key_terms"][0]
        assert analysis["key_terms"][0]["value"] == "$900/month"
        assert report.quotes_removed == 2

    def test_drops_empty_citation_and_quote_strings_without_counting_removals(self) -> None:
        data = _analysis_with(
            [
                {
                    "severity": "low",
                    "title": "Pets",
                    "explanation": "May apply.",
                    "citation": "",
                    "original_quote": "  ",
                }
            ]
        )
        analysis, report = ground_analysis(data, "CA", LEASE, SAMPLE_PACK)
        assert "citation" not in analysis["potential_issues"][0]
        assert "original_quote" not in analysis["potential_issues"][0]
        assert report == GroundingReport(
            citations_kept=0, citations_removed=0, quotes_kept=0, quotes_removed=0
        )

    def test_does_not_mutate_input_analysis(self) -> None:
        data = _analysis_with(
            [
                {
                    "severity": "low",
                    "title": "Deposit",
                    "explanation": "May apply.",
                    "citation": "Fake § 1",
                }
            ]
        )
        ground_analysis(data, "CA", LEASE, SAMPLE_PACK)
        assert data["potential_issues"][0]["citation"] == "Fake § 1"

    def test_california_production_fixture_grounds_cleanly(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("CONFIRMED_ONLY", "false")
        fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
        analysis, report = ground_analysis(
            fixture["analysis"], fixture["state"], fixture["leaseText"], SAMPLE_PACK
        )
        # Issue 0 in the v1 production fixture cited Cal. Civ. Code § 1940.5(g)
        # (waterbeds), which was corrected to § 1950.5 via packs/corrections.yaml.
        assert report.citations_removed == 1
        assert report.quotes_removed == 0
        assert report.citations_kept == 4
        assert report.quotes_kept > 0
        assert len(analysis["potential_issues"]) == len(fixture["analysis"]["potential_issues"])

    def test_california_production_fixture_strips_tampered_citation_and_quote(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("CONFIRMED_ONLY", "false")
        fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
        tampered = copy.deepcopy(fixture["analysis"])
        tampered["potential_issues"][1]["citation"] = "Cal. Civ. Code § 9999.99"
        tampered["potential_issues"][1]["original_quote"] = (
            "Tenant agrees to forfeit the deposit on demand"
        )
        analysis, report = ground_analysis(
            tampered, fixture["state"], fixture["leaseText"], SAMPLE_PACK
        )
        assert report.citations_removed == 2  # v1 1940.5(g) + tampered 9999.99
        assert report.quotes_removed == 1
        assert "citation" not in analysis["potential_issues"][1]
        expected_title = fixture["analysis"]["potential_issues"][1]["title"]
        assert analysis["potential_issues"][1]["title"] == expected_title
        assert "original_quote" not in analysis["potential_issues"][1]
