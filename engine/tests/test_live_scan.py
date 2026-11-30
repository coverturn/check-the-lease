"""Live end-to-end test against Groq (skipped unless GROQ_API_KEY is set)."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from engine.llm import GroqLLM
from engine.packs import load_pack
from engine.pipeline import (
    Intake,
    is_known_citation,
    known_citations,
    quote_appears_in_lease,
    run_pipeline,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK_DIR = REPO_ROOT / "packs" / "sample"
SAMPLE_LEASE_PATH = REPO_ROOT / "frontend" / "public" / "sample-lease.pdf"


@pytest.mark.live
@pytest.mark.skipif(
    not os.environ.get("GROQ_API_KEY", "").strip(),
    reason="GROQ_API_KEY is not set; skipping live Groq scan test",
)
def test_live_scan_california_sample_lease() -> None:
    pack = load_pack(SAMPLE_PACK_DIR)
    llm = GroqLLM()
    lease_bytes = SAMPLE_LEASE_PATH.read_bytes()
    lease_text = lease_bytes.decode("utf-8")

    run = run_pipeline(lease_bytes, Intake(state="CA"), pack, llm)
    result = run.result
    known = known_citations("CA", pack)

    assert len(result.potential_issues) >= 1
    seen_keys: set[tuple[str | None, str]] = set()
    for issue in result.potential_issues:
        if issue.original_quote:
            assert quote_appears_in_lease(issue.original_quote, lease_text)
        if issue.citation:
            assert is_known_citation(issue.citation, known)
        key = (issue.rule_id, issue.title.strip().lower())
        assert key not in seen_keys
        seen_keys.add(key)
    for term in result.key_terms:
        if term.original_quote:
            assert quote_appears_in_lease(term.original_quote, lease_text)
