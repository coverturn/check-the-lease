"""Unit tests for Stage 9 statute collection helpers, agent verification pass, and DB hydration."""

from __future__ import annotations

import json
import shutil
from datetime import date
from pathlib import Path

import httpx
import pytest

from engine.llm import FakeLLM
from engine.packs import load_pack
from engine.retrieval.pgvector import PgVectorRuleRetriever
from scripts.collect_statutes import update_coverage_report
from scripts.statute_sources.base import RobotsGuard
from scripts.statute_sources.http_helpers import (
    DiskHttpCache,
    html_to_plain_text,
    is_same_host_redirect,
    polite_get,
)
from scripts.verify_rules import find_verbatim_quote, verify_rules

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_DIR = REPO_ROOT / "packs" / "sample"


def test_same_host_redirect_blocks_off_origin_hosts() -> None:
    assert is_same_host_redirect(
        "https://statutes.capitol.texas.gov/Docs/PR/htm/PR.92.htm",
        "https://www.statutes.capitol.texas.gov/Docs/PR/htm/PR.92.htm",
    )
    assert not is_same_host_redirect(
        "https://statutes.capitol.texas.gov/Docs/PR/htm/PR.92.htm",
        "https://evil.example.com/Docs/PR/htm/PR.92.htm",
    )
    assert is_same_host_redirect(
        "https://leg.state.fl.us/statutes/",
        "https://www.flsenate.gov/Laws/Statutes",
        allowed_hosts={"flsenate.gov"},
    )


def test_polite_get_enforces_same_host_redirects_and_caches_to_disk(tmp_path: Path) -> None:
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(str(request.url))
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        if request.url.path == "/ok":
            return httpx.Response(
                200, text="<html><body><p>Section 1. Deposit limit.</p></body></html>"
            )
        if request.url.path == "/evil-redirect":
            return httpx.Response(302, headers={"Location": "https://attacker.example/pwn"})
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    cache = DiskHttpCache(tmp_path / "cache")
    robots = RobotsGuard()

    with httpx.Client(transport=transport) as client:
        body, final_url, err = polite_get(
            "https://official.state.gov/ok", client, robots, cache=cache
        )
        assert err is None
        assert final_url == "https://official.state.gov/ok"
        assert body is not None and "Deposit limit" in html_to_plain_text(body)

        # Second call hits disk cache (no extra HTTP request).
        before_count = len(calls)
        body2, _, err2 = polite_get("https://official.state.gov/ok", client, robots, cache=cache)
        assert err2 is None
        assert body2 == body
        assert len(calls) == before_count

        # Cross-host redirect is rejected.
        body3, _, err3 = polite_get(
            "https://official.state.gov/evil-redirect", client, robots, cache=cache
        )
        assert body3 is None
        assert err3 is not None and "cross-host redirect" in err3.lower()


def test_coverage_report_writes_markdown_table(tmp_path: Path) -> None:
    update_coverage_report(
        tmp_path,
        jurisdiction="TX",
        citations_total=10,
        found_count=10,
        not_found_count=0,
        source_label="Texas Legislature (statutes.capitol.texas.gov)",
    )
    md = (tmp_path / "statutes" / "COVERAGE.md").read_text(encoding="utf-8")
    assert "| TX | 10 | 10 | 0 | Texas Legislature (statutes.capitol.texas.gov) |" in md


def test_find_verbatim_quote_requires_exact_match_and_min_length() -> None:
    statute = "Sec. 92.103. The landlord shall refund a security deposit on or before the 30th day."
    assert find_verbatim_quote("too short", statute) is None
    assert find_verbatim_quote("nonexistent wording not in the text at all", statute) is None
    matched = find_verbatim_quote(
        "The landlord shall refund a security deposit on or before the 30th day.",
        statute,
    )
    assert matched is not None
    assert matched in statute


def test_verify_rules_template_first_verbatim_quotes_and_review_md(tmp_path: Path) -> None:
    pack_dir = tmp_path / "pack"
    shutil.copytree(SAMPLE_DIR, pack_dir)
    # Reset verification.yaml to empty so we test the verifier end to end on CA rules.
    (pack_dir / "verification.yaml").write_text("rules: {}\n", encoding="utf-8")

    pack = load_pack(pack_dir)
    # Pick a real verbatim quote from civ-1942.md (CA.011 is a template rule!)
    ca11_text = pack.statutes["CA/civ-1942"].text
    real_quote = next(
        line.strip() for line in ca11_text.splitlines() if len(line.strip()) >= 40
    )[:80]
    assert real_quote in ca11_text

    # FakeLLM returns:
    # 1st call (CA.008, template=True -> runs before non-template rules): contradicts -> REVIEW.md
    # 2nd call (CA.011, template=True): supports + real quote from CA/civ-1942 -> verified
    # 3rd call (CA.002, non-template): supports + FAKE quote -> stays unverified!
    # Remaining calls: cannot_tell -> stays unverified.
    responses = [
        json.dumps(
            {
                "verdict": "contradicts",
                "statute_ref": "CA/civ-1950.5",
                "supporting_quote": "not all disclosures match this summary",
                "reason": "Only covers a subset.",
            }
        ),
        json.dumps(
            {
                "verdict": "supports",
                "statute_ref": "CA/civ-1942",
                "supporting_quote": real_quote,
                "reason": "Statute permits repair and deduct.",
            }
        ),
        json.dumps(
            {
                "verdict": "supports",
                "statute_ref": "CA/civ-1954",
                "supporting_quote": "Invented quote definitely not inside the statute text.",
                "reason": "Hallucinated quote.",
            }
        ),
    ] + [
        json.dumps(
            {
                "verdict": "cannot_tell",
                "statute_ref": "",
                "supporting_quote": "",
                "reason": "Not checked in test.",
            }
        )
        for _ in range(10)
    ]
    llm = FakeLLM(responses=responses)

    summary = verify_rules(
        pack_path=pack_dir,
        jurisdictions=["CA"],
        llm=llm,
        max_budget_usd=3.00,
        today=date(2026, 12, 1),
    )

    assert summary["verified"] == 1
    assert summary["contradicted"] == 1
    # Verify template rules were sent to the model BEFORE non-template rules.
    first_prompt = llm.calls[0][0][1].content
    assert "TEMPLATE_RULE: True" in first_prompt

    # Reload pack and confirm verified quote appears word for word in statute text.
    reloaded = load_pack(pack_dir)
    by_id = {r.id: r for r in reloaded.rules_for("CA")}
    verified_rules = [r for r in by_id.values() if r.verification.status == "verified"]
    assert len(verified_rules) == 1
    vr = verified_rules[0]
    assert vr.template is True
    assert vr.verification.checked_by == "agent"
    assert vr.verification.quote is not None
    assert any(vr.verification.quote in reloaded.statutes[ref].text for ref in vr.statute_refs)

    # Contradicted rule is listed in REVIEW.md and NOT marked verified.
    review_md = (pack_dir / "REVIEW.md").read_text(encoding="utf-8")
    assert "Total contradicted rules: **1**" in review_md
    # Hallucinated quote rule stays unverified.
    assert by_id["us-lease.CA.002"].verification.status == "unverified"


def test_verify_rules_stops_when_budget_cap_exceeded(tmp_path: Path) -> None:
    pack_dir = tmp_path / "pack"
    shutil.copytree(SAMPLE_DIR, pack_dir)
    (pack_dir / "verification.yaml").write_text("rules: {}\n", encoding="utf-8")
    (pack_dir / ".verify_spend.json").write_text(
        json.dumps({"total_cost_usd": 3.00, "calls": 100}), encoding="utf-8"
    )
    with pytest.raises(RuntimeError, match="exceeds cap"):
        verify_rules(pack_path=pack_dir, jurisdictions=["CA"], max_budget_usd=3.00)


def test_pgvector_retriever_hydrates_pack_verification_and_template() -> None:
    pack = load_pack(SAMPLE_DIR)
    retriever = PgVectorRuleRetriever(pack)
    row = (
        "us-lease.CA.006",
        "Security deposit limit",
        "Cal. Civ. Code § 1950.5",
        ["deposit"],
        ["CA/civ-1950.5"],
        ["renter", "landlord"],
        0.95,
    )
    hydrated = retriever._hydrate_rule(row)
    assert hydrated.verification.status == "corrected"
    assert hydrated.verification.is_checked is True
    assert hydrated.verification.quote is not None

    row_tmpl = (
        "us-lease.CA.008",
        "Disclosures",
        "Cal. Civ. Code § 1940.6",
        ["disclosures"],
        ["CA/civ-1950.5"],
        ["renter", "landlord"],
        0.9,
    )
    hydrated_tmpl = retriever._hydrate_rule(row_tmpl)
    assert hydrated_tmpl.template is True
    assert hydrated_tmpl.verification.status == "unverified"
