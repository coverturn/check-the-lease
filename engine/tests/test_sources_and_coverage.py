"""Tests for Day 11 plain-code source register, fake-page diff, staleness, and coverage."""

from __future__ import annotations

import json
import shutil
from datetime import date, timedelta
from pathlib import Path

import httpx
import yaml
from fastapi.testclient import TestClient

from engine.app.main import create_app
from engine.cli import run_cli
from engine.packs import load_pack
from engine.packs.schema import Rule, RuleVerification
from engine.pipeline.escalate import STALE_RULE_REASON, escalate_findings
from engine.pipeline.models import Clause, Document, Finding, Plan, RetrievedRule
from engine.pipeline.score import score_findings
from engine.sources import (
    UNREACHABLE_ALERT_THRESHOLD,
    build_source_register,
    check_sources,
    find_verified_rules_without_sources,
    fingerprint_text,
    load_source_register,
    save_source_register,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_DIR = REPO_ROOT / "packs" / "sample"


def _make_mini_pack(tmp_path: Path, *, statute_url: str, statute_text: str) -> Path:
    """Create a minimal single-jurisdiction pack with one verified and one unverified rule."""
    pack_dir = tmp_path / "pack"
    shutil.copytree(SAMPLE_DIR / "prompts", pack_dir / "prompts")
    (pack_dir / "rules").mkdir(parents=True)
    (pack_dir / "statutes" / "TX").mkdir(parents=True)

    manifest = yaml.safe_load((SAMPLE_DIR / "pack.yaml").read_text(encoding="utf-8"))
    manifest["jurisdictions"] = {"TX": "Texas"}
    (pack_dir / "pack.yaml").write_text(yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8")

    rules = [
        {
            "id": "us-lease.TX.001",
            "text": "Deposit must be returned within 30 days.",
            "citation": "Tex. Prop. Code § 92.103",
            "clause_types": ["deposit"],
            "statute_refs": ["TX/prop-92.103"],
            "applies_to": ["renter", "landlord"],
        },
        {
            "id": "us-lease.TX.002",
            "text": "Unverified rule sharing the same statute.",
            "citation": "Tex. Prop. Code § 92.103",
            "clause_types": ["deposit"],
            "statute_refs": ["TX/prop-92.103"],
            "applies_to": ["renter", "landlord"],
        },
    ]
    (pack_dir / "rules" / "TX.yaml").write_text(
        yaml.safe_dump(rules, sort_keys=False), encoding="utf-8"
    )

    front = yaml.safe_dump(
        {
            "citation": "Tex. Prop. Code § 92.103",
            "source_url": statute_url,
            "date_fetched": "2026-11-30",
        },
        sort_keys=False,
    ).strip()
    (pack_dir / "statutes" / "TX" / "prop-92.103.md").write_text(
        f"---\n{front}\n---\n\n{statute_text}\n", encoding="utf-8"
    )

    (pack_dir / "verification.yaml").write_text(
        yaml.safe_dump(
            {
                "rules": {
                    "us-lease.TX.001": {
                        "status": "verified",
                        "checked_by": "human",
                        "checked_on": "2026-11-30",
                        "source_url": statute_url,
                        "quote": (
                            "The landlord shall refund a security deposit "
                            "on or before the 30th day."
                        ),
                    }
                }
            },
            sort_keys=False,
        ),
        encoding="utf-8",
    )

    pack = load_pack(pack_dir)
    reg = build_source_register(pack)
    save_source_register(pack_dir / "sources.yaml", reg)
    return pack_dir


def test_every_verified_rule_in_sample_pack_has_a_registered_source() -> None:
    pack = load_pack(SAMPLE_DIR)
    register = load_source_register(SAMPLE_DIR / "sources.yaml")
    assert find_verified_rules_without_sources(pack, register) == []

    # Removing one source causes validation to catch every dependent verified rule.
    dropped = register.model_copy(
        update={"sources": {k: v for k, v in register.sources.items() if k != "CA/civ-1954"}}
    )
    missing = find_verified_rules_without_sources(pack, dropped)
    assert "us-lease.CA.002" in missing


def test_unchanged_and_formatting_only_fake_pages_raise_no_alarm(tmp_path: Path) -> None:
    url = "https://statutes.example.gov/pr/92.103"
    original_text = (
        "Sec. 92.103. The landlord shall refund a security deposit on or before the 30th day."
    )
    pack_dir = _make_mini_pack(tmp_path, statute_url=url, statute_text=original_text)

    # Same text wrapped in HTML chrome, nav, script, curly quotes, and extra whitespace.
    reformatted_html = (
        "<html><head><style>.x{color:red}</style><script>var x=1;</script></head>"
        "<body><nav>Home | Search</nav><main><p>Sec.   92.103.\n\n"
        "The landlord shall refund a security deposit\t on or before the 30th day.</p>"
        "</main><footer>Copyright 2026</footer></body></html>"
    )
    assert fingerprint_text(original_text) == fingerprint_text(reformatted_html)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        return httpx.Response(200, text=reformatted_html)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        report = check_sources(
            pack_dir,
            client=client,
            delay_seconds=0.0,
            today=date(2026, 12, 1),
        )

    assert report.unchanged == 1
    assert report.changed == 0
    assert report.unreachable == 0
    assert report.downgraded_rules == []

    # Snapshot and SHA-256 metadata were saved to disk.
    snap = Path(report.items[0].saved_snapshot_path or "")
    assert snap.is_file()
    meta = json.loads(snap.with_suffix(".meta.json").read_text(encoding="utf-8"))
    assert meta["sha256"] == fingerprint_text(original_text)

    # Verification status stays verified and unverified rule is never upgraded.
    reloaded = load_pack(pack_dir)
    by_id = {r.id: r for r in reloaded.rules_for("TX")}
    assert by_id["us-lease.TX.001"].verification.status == "verified"
    assert by_id["us-lease.TX.002"].verification.status == "unverified"


def test_changed_fake_page_downgrades_dependent_rules_and_saves_new_fingerprint(
    tmp_path: Path,
) -> None:
    url = "https://statutes.example.gov/pr/92.103"
    original_text = (
        "Sec. 92.103. The landlord shall refund a security deposit on or before the 30th day."
    )
    amended_html = (
        "<html><body><p>Sec. 92.103. The landlord shall refund a security deposit "
        "on or before the 14th day after the tenant surrenders the premises.</p></body></html>"
    )
    pack_dir = _make_mini_pack(tmp_path, statute_url=url, statute_text=original_text)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(200, text=amended_html)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        report = check_sources(
            pack_dir,
            client=client,
            delay_seconds=0.0,
            today=date(2026, 12, 1),
        )

    assert report.changed == 1
    assert report.unchanged == 0
    assert report.downgraded_rules == ["us-lease.TX.001"]
    assert report.items[0].new_sha256 == fingerprint_text(amended_html)
    assert report.items[0].old_sha256 != report.items[0].new_sha256

    # Reloaded pack confirms TX.001 was immediately downgraded to unverified (safe direction).
    reloaded = load_pack(pack_dir)
    by_id = {r.id: r for r in reloaded.rules_for("TX")}
    assert by_id["us-lease.TX.001"].verification.status == "unverified"
    assert by_id["us-lease.TX.001"].verification.quote is None
    assert by_id["us-lease.TX.002"].verification.status == "unverified"

    # sources.yaml now stores the new fingerprint and sources-report.json was written.
    updated_reg = load_source_register(pack_dir / "sources.yaml")
    assert updated_reg.sources["TX/prop-92.103"].sha256 == fingerprint_text(amended_html)
    report_json = json.loads((pack_dir / "sources-report.json").read_text(encoding="utf-8"))
    assert report_json["changed"] == 1
    assert report_json["downgraded_rules"] == ["us-lease.TX.001"]


def test_unreachable_three_runs_in_a_row_is_reported_and_never_verifies(tmp_path: Path) -> None:
    url = "https://statutes.example.gov/pr/92.103"
    original_text = (
        "Sec. 92.103. The landlord shall refund a security deposit on or before the 30th day."
    )
    pack_dir = _make_mini_pack(tmp_path, statute_url=url, statute_text=original_text)
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(503, text="Service Unavailable")

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        for run_num in range(1, UNREACHABLE_ALERT_THRESHOLD + 1):
            report = check_sources(
                pack_dir,
                client=client,
                delay_seconds=0.0,
                sleep_fn=sleeps.append,
                today=date(2026, 12, run_num),
            )
            assert report.unreachable == 1
            assert report.items[0].consecutive_failures == run_num
            if run_num < UNREACHABLE_ALERT_THRESHOLD:
                assert report.items[0].alert_unreachable is False
                assert report.repeatedly_unreachable == []
            else:
                assert report.items[0].alert_unreachable is True
                assert report.repeatedly_unreachable == ["TX/prop-92.103"]

    # Unverified rule stays unverified; no path raised it.
    reloaded = load_pack(pack_dir)
    by_id = {r.id: r for r in reloaded.rules_for("TX")}
    assert by_id["us-lease.TX.002"].verification.status == "unverified"


def test_polite_fetcher_obeys_robots_and_blocks_cross_host_redirects(tmp_path: Path) -> None:
    url = "https://statutes.example.gov/blocked/92.103"
    pack_dir = _make_mini_pack(tmp_path, statute_url=url, statute_text="Section text here.")

    def robots_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text="User-agent: *\nDisallow: /blocked/\n")
        return httpx.Response(200, text="Should never be fetched")

    with httpx.Client(transport=httpx.MockTransport(robots_handler)) as client:
        report = check_sources(pack_dir, client=client, delay_seconds=0.0)
    assert report.unreachable == 1
    assert report.items[0].error is not None and "robots.txt" in report.items[0].error

    def redirect_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(302, headers={"Location": "https://attacker.example/steal"})

    with httpx.Client(transport=httpx.MockTransport(redirect_handler)) as client:
        report2 = check_sources(pack_dir, client=client, delay_seconds=0.0)
    assert report2.unreachable == 1
    assert report2.items[0].error is not None and "cross-host redirect" in report2.items[0].error


def test_stale_verified_rule_over_120_days_loses_high_confidence_and_escalates() -> None:
    pack = load_pack(SAMPLE_DIR)
    stale_date = date.today() - timedelta(days=125)
    stale_rule = Rule(
        id="us-lease.CA.999",
        text="Stale verified rule.",
        citation="Cal. Civ. Code § 1950.5",
        clause_types=["deposit"],
        verification=RuleVerification(
            status="verified",
            checked_on=stale_date,
            source_url="https://downloads.leginfo.legislature.ca.gov/pubinfo_2025.zip",
            checked_by="human",
            quote="exact statute quote",
        ),
    )
    assert stale_rule.verification.is_stale() is True

    clause = Clause(
        clause_type="deposit",
        label="Deposit",
        value="$5,000",
        original_quote="Tenant shall pay $5,000 deposit.",
    )
    finding = Finding(
        clause=clause,
        retrieved_rules=[RetrievedRule(rule=stale_rule, score=1.0)],
        rule_id=stale_rule.id,
        title="Deposit issue",
        explanation="May exceed cap.",
        citation=stale_rule.citation,
        original_quote=clause.original_quote,
        severity_signal=0.85,
        verified=True,
    )
    scored = score_findings([finding], pack)
    assert scored[0].confidence < pack.config.scoring.confidence_high_min
    assert scored[0].confidence_label != "high"

    plan = Plan(is_target_contract=True, jurisdiction="CA")
    doc = Document(text="x" * 500, pages=1, method="plain_text", quality_score=1.0, char_count=500)
    escalated, _ = escalate_findings(scored, plan, doc, pack, clause_count=1)
    assert escalated[0].escalated is True
    assert STALE_RULE_REASON in escalated[0].escalation_reasons


def test_get_v1_coverage_endpoint_returns_jurisdiction_counts_and_last_checked() -> None:
    pack = load_pack(SAMPLE_DIR)
    app = create_app(pack=pack)
    client = TestClient(app)

    resp = client.get("/v1/coverage")
    assert resp.status_code == 200
    body = resp.json()
    assert body["pack_id"] == "us-lease"
    assert body["jurisdiction_count"] == 1
    assert body["totals"]["total_rules"] == 11
    assert body["totals"]["active_rules"] == 10
    assert body["totals"]["verified"] == 6
    assert body["totals"]["corrected"] == 1
    assert body["totals"]["superseded"] == 1
    assert body["totals"]["unverified"] == 3
    assert body["totals"]["due_for_recheck"] == 0

    ca = body["jurisdictions"][0]
    assert ca["code"] == "CA"
    assert ca["name"] == "California"
    assert ca["last_checked"] == "2026-11-30"


def test_cli_sources_build_writes_register(tmp_path: Path) -> None:
    pack_dir = tmp_path / "sample_copy"
    shutil.copytree(SAMPLE_DIR, pack_dir)
    (pack_dir / "sources.yaml").unlink(missing_ok=True)

    rc = run_cli(["sources", "build", "--pack-path", str(pack_dir)])
    assert rc == 0
    reg = load_source_register(pack_dir / "sources.yaml")
    assert "CA/civ-1950.5" in reg.sources
    assert "us-lease.CA.006" in reg.sources["CA/civ-1950.5"].rule_ids
