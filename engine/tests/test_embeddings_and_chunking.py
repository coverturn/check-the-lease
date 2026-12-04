"""Offline unit tests for embeddings, statute front-matter loading, and chunking."""

from __future__ import annotations

import math
from datetime import date
from pathlib import Path

import pytest
import yaml

from engine.packs import PackLoadError, StatuteDocument, load_pack
from engine.retrieval import EMBEDDING_DIMENSION, FakeEmbedder, chunk_statute


def _cosine(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b, strict=True))


def test_fake_embedder_is_deterministic_unit_length_and_overlap_sensitive() -> None:
    embedder = FakeEmbedder()
    vecs1 = embedder.embed(
        [
            "Security deposit must be returned within 21 days of move-out.",
            "Landlord returns the security deposit within 21 days after move out.",
            "Tenant may keep two indoor cats with a pet deposit.",
            "   ",
        ]
    )
    vecs2 = embedder.embed(["Security deposit must be returned within 21 days of move-out."])

    assert len(vecs1) == 4
    assert all(len(v) == EMBEDDING_DIMENSION for v in vecs1)
    assert vecs1[0] == vecs2[0]
    for v in vecs1:
        assert math.isclose(math.sqrt(sum(x * x for x in v)), 1.0, abs_tol=1e-6)
        assert all(not math.isnan(x) for x in v)

    sim_related = _cosine(vecs1[0], vecs1[1])
    sim_unrelated = _cosine(vecs1[0], vecs1[2])
    assert sim_related > sim_unrelated


def test_chunk_statute_splits_by_subsection_and_preserves_citation() -> None:
    doc = StatuteDocument(
        statute_ref="CA/civ-1950.5",
        jurisdiction_code="CA",
        citation="Cal. Civ. Code § 1950.5",
        source_url="https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=1950.5.",
        date_fetched=date(2026, 11, 30),
        text=(
            "Section 1950.5\n\n"
            "(a) This section applies to security for a rental agreement.\n\n"
            "(b) As used in this section, security means any payment or deposit.\n\n"
            "(c) A landlord may not demand security in excess of one month's rent."
        ),
    )
    chunks = chunk_statute(doc)
    assert len(chunks) == 4
    assert [c.subsection for c in chunks] == ["preamble", "(a)", "(b)", "(c)"]
    assert [c.id for c in chunks] == [
        "CA/civ-1950.5#000",
        "CA/civ-1950.5#001",
        "CA/civ-1950.5#002",
        "CA/civ-1950.5#003",
    ]
    assert all(c.citation == "Cal. Civ. Code § 1950.5" for c in chunks)
    assert all(c.statute_ref == "CA/civ-1950.5" for c in chunks)


def test_load_pack_reads_statutes_front_matter_and_fails_on_bad_file(tmp_path: Path) -> None:
    manifest = {
        "id": "test-pack",
        "name": "Test Pack",
        "contract_type": "residential lease",
        "jurisdictions": {"CA": "California"},
        "clause_types": ["deposit"],
        "required_disclaimers": {"en": "Info only."},
        "output_languages": ["en"],
        "scoring": {
            "confidence_high_min": 0.8,
            "confidence_medium_min": 0.5,
            "low_confidence_escalate_below": 0.5,
            "base_confidence": 0.5,
            "retrieval_weight": 0.2,
            "citation_bonus": 0.15,
            "quote_bonus": 0.15,
            "severity_high_min": 0.75,
            "severity_medium_min": 0.4,
            "min_document_chars": 200,
        },
    }
    (tmp_path / "rules").mkdir()
    (tmp_path / "statutes" / "CA").mkdir(parents=True)
    (tmp_path / "pack.yaml").write_text(yaml.safe_dump(manifest), encoding="utf-8")
    sample_rule = [{"id": "test.CA.001", "text": "Deposit cap.", "clause_types": ["deposit"]}]
    (tmp_path / "rules" / "CA.yaml").write_text(
        yaml.safe_dump(sample_rule),
        encoding="utf-8",
    )
    (tmp_path / "statutes" / "CA" / "civ-1950.5.md").write_text(
        "---\n"
        "citation: Cal. Civ. Code § 1950.5\n"
        "source_url: https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=1950.5.\n"
        "date_fetched: '2026-11-30'\n"
        "---\n\n"
        "(a) Verbatim statute text.\n",
        encoding="utf-8",
    )

    pack = load_pack(tmp_path)
    assert "CA/civ-1950.5" in pack.statutes
    assert pack.statutes["CA/civ-1950.5"].citation == "Cal. Civ. Code § 1950.5"
    assert pack.version_tag()

    # Corrupt front matter must fail loudly.
    (tmp_path / "statutes" / "CA" / "civ-1950.5.md").write_text(
        "No front matter here", encoding="utf-8"
    )
    with pytest.raises(PackLoadError, match="front matter"):
        load_pack(tmp_path)
