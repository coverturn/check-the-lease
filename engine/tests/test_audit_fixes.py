"""Regression tests for the independent audit of 30 November 2026.

Each test reproduces a scenario from ``docs/audit-2026-11-30.md`` and fails on the
code as it stood at the audited commit. The finding number is in each test name.
"""

from __future__ import annotations

import io
import time
from pathlib import Path

import docx
import httpx
import pypdf
import pytest

from engine.llm import FakeLLM
from engine.llm.groq import _safe_error_detail
from engine.packs import load_pack
from engine.pipeline import analyse_clauses, extract_clauses, ingest
from engine.pipeline.errors import IngestError
from engine.pipeline.ingest import (
    MAX_DOCUMENT_CHARS,
    MAX_DOCX_UNCOMPRESSED_BYTES,
    MAX_PDF_PAGES,
)
from engine.pipeline.models import Clause, Intake, Plan
from engine.retrieval import InMemoryRuleRetriever

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")


def _inflating_docx(uncompressed_bytes: int) -> bytes:
    """Build a real, valid .docx that is small on the wire and inflates to a huge size.

    It is made with python-docx itself, so the parser accepts it. Repeated characters
    compress to a small fraction of their size.
    """
    document = docx.Document()
    paragraph = "a" * 10_000
    # Many ordinary paragraphs, not one giant one: the XML parser refuses a single
    # text node of this size, which would hide the problem being tested.
    for _ in range(uncompressed_bytes // len(paragraph) + 1):
        document.add_paragraph(paragraph)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


class TestFinding1BoundedWorkPerUpload:
    def test_small_docx_that_inflates_is_refused_without_unpacking(self) -> None:
        payload = _inflating_docx(MAX_DOCX_UNCOMPRESSED_BYTES + 5 * 1024 * 1024)
        assert len(payload) < 500 * 1024, "the attack file must be small on the wire"

        started = time.perf_counter()
        with pytest.raises(IngestError) as caught:
            ingest(payload)
        elapsed = time.perf_counter() - started

        # The audited code accepted this file and returned tens of millions of characters.
        assert caught.value.code == "ARCHIVE_TOO_LARGE"
        assert caught.value.http_status == 400
        assert elapsed < 1.0, "the refusal must not depend on inflating the archive"

    def test_text_longer_than_the_cap_is_refused_not_cut(self) -> None:
        paragraph = "Tenant shall pay rent on the first day of each month. "
        text = paragraph * (MAX_DOCUMENT_CHARS // len(paragraph) + 50)

        with pytest.raises(IngestError) as caught:
            ingest(text.encode("utf-8"))

        assert caught.value.code == "DOCUMENT_TOO_LONG"
        assert "too long" in caught.value.user_message

    def test_text_at_the_cap_yields_a_bounded_number_of_sections(self) -> None:
        paragraph = "Tenant shall pay rent on the first day of each month.\n\n"
        text = paragraph * ((MAX_DOCUMENT_CHARS - 1000) // len(paragraph))

        document = ingest(text.encode("utf-8"))

        assert document.char_count <= MAX_DOCUMENT_CHARS
        assert len(document.sections) <= 30

    def test_pdf_with_too_many_pages_is_refused_before_text_extraction(self) -> None:
        writer = pypdf.PdfWriter()
        for _ in range(MAX_PDF_PAGES + 1):
            writer.add_blank_page(width=200, height=200)
        buffer = io.BytesIO()
        writer.write(buffer)

        with pytest.raises(IngestError) as caught:
            ingest(buffer.getvalue())

        assert caught.value.code == "DOCUMENT_TOO_LONG"
        assert str(MAX_PDF_PAGES) in caught.value.user_message


class TestFinding6ProviderErrorBodyNeverKept:
    MARKER = "LEASE-TEXT-MARKER-Tenant-Jordan-Avery-615-Cedar-Street"

    def test_error_detail_keeps_only_type_and_code(self) -> None:
        response = httpx.Response(
            400,
            json={
                "error": {
                    "message": f"Failed to generate JSON: {self.MARKER}",
                    "type": "invalid_request_error",
                    "code": "json_validate_failed",
                    "failed_generation": f'{{"clauses": "{self.MARKER}"}}',
                }
            },
        )

        detail = _safe_error_detail(response)

        assert self.MARKER not in detail
        assert detail == "type=invalid_request_error code=json_validate_failed"

    def test_unparseable_body_is_not_echoed(self) -> None:
        response = httpx.Response(502, text=f"<html>upstream said {self.MARKER}</html>")

        assert self.MARKER not in _safe_error_detail(response)

    def test_code_field_carrying_free_text_is_dropped(self) -> None:
        response = httpx.Response(400, json={"error": {"type": "x", "code": self.MARKER + " !"}})

        assert self.MARKER not in _safe_error_detail(response)


class TestFinding15BlankModelOutputDoesNotCrash:
    def test_extract_skips_items_with_blank_label_or_quote(self) -> None:
        document = ingest(
            b"RESIDENTIAL LEASE\n\nTenant shall pay a security deposit of $2,000.\n\n"
            b"Landlord may enter the premises with 24 hours written notice."
        )
        plan = Plan(is_target_contract=True, jurisdiction="CA", clause_types=["deposit"])
        llm = FakeLLM(
            [
                {
                    "clauses": [
                        {
                            "clause_type": "deposit",
                            "label": "   ",
                            "value": "$2,000",
                            "original_quote": "Tenant shall pay a security deposit of $2,000.",
                        },
                        {
                            "clause_type": "deposit",
                            "label": "Security deposit",
                            "value": "  ",
                            "original_quote": "Tenant shall pay a security deposit of $2,000.",
                        },
                    ]
                }
            ]
        )

        clauses, _ = extract_clauses(document, plan, SAMPLE_PACK, llm)

        assert [clause.label for clause in clauses] == ["Security deposit"]
        assert clauses[0].value == "Not specified"

    def test_analyse_skips_findings_with_blank_text(self) -> None:
        clause = Clause(
            clause_type="deposit",
            label="Security deposit",
            value="$7,200",
            original_quote="Tenant shall pay a security deposit of $7,200.",
        )
        plan = Plan(is_target_contract=True, jurisdiction="CA", clause_types=["deposit"])
        llm = FakeLLM(
            [
                {
                    "findings": [
                        {
                            "rule_id": "us-lease.CA.003",
                            "title": "  ",
                            "explanation": "This clause may conflict with state law.",
                            "citation": None,
                            "severity_signal": 0.5,
                        }
                    ]
                }
            ]
        )

        findings, _ = analyse_clauses(
            [clause], plan, Intake(state="CA"), SAMPLE_PACK, InMemoryRuleRetriever(SAMPLE_PACK), llm
        )

        assert findings == []


class TestFinding14CitationComesFromTheChosenRule:
    def _run(self, rule_id: str | None, citation: str | None) -> list:
        clause = Clause(
            clause_type="deposit",
            label="Security deposit",
            value="$7,200",
            original_quote="Tenant shall pay a security deposit of $7,200.",
        )
        plan = Plan(is_target_contract=True, jurisdiction="CA", clause_types=["deposit"])
        llm = FakeLLM(
            [
                {
                    "findings": [
                        {
                            "rule_id": rule_id,
                            "title": "Deposit may exceed the cap",
                            "explanation": "This clause may exceed the statutory deposit cap.",
                            "citation": citation,
                            "severity_signal": 0.9,
                        }
                    ]
                }
            ]
        )
        findings, _ = analyse_clauses(
            [clause], plan, Intake(state="CA"), SAMPLE_PACK, InMemoryRuleRetriever(SAMPLE_PACK), llm
        )
        return findings

    def test_model_cannot_pair_a_rule_with_another_rules_statute(self) -> None:
        rule = next(r for r in SAMPLE_PACK.rules_for("CA") if r.id == "us-lease.CA.003")

        findings = self._run("us-lease.CA.003", "Cal. Civ. Code § 1954")

        assert findings[0].rule_id == "us-lease.CA.003"
        assert findings[0].citation == rule.citation

    def test_loose_subsection_text_is_not_accepted_as_a_citation(self) -> None:
        rule = next(r for r in SAMPLE_PACK.rules_for("CA") if r.id == "us-lease.CA.003")

        findings = self._run("us-lease.CA.003", f"{rule.citation} or 99")

        assert findings[0].citation == rule.citation

    def test_citation_without_a_rule_is_dropped(self) -> None:
        findings = self._run(None, "Cal. Civ. Code § 1950.5")

        assert findings[0].rule_id is None
        assert findings[0].citation is None
