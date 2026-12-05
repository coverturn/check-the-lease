"""Tests with fake statutes and fake rule files for schema, importer, CONFIRMED_ONLY, and diff."""

from __future__ import annotations

import hashlib
import json
import shutil
from datetime import date
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml
from fastapi.testclient import TestClient

from engine.app.main import create_app
from engine.cli import run_cli
from engine.llm import FakeLLM, Message
from engine.packs import (
    RuleImportError,
    import_rules_for_place,
    load_pack,
)
from engine.pipeline.models import Clause
from engine.retrieval import InMemoryRuleRetriever, PgVectorRuleRetriever
from engine.sources import check_sources

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_DIR = REPO_ROOT / "packs" / "sample"

STATUTE_92_103 = (
    "Sec. 92.103. OBLIGATION TO REFUND.\n"
    "(a) Except as provided by Section 92.107, the landlord shall refund a security\n"
    "deposit to the tenant on or before the 30th day after the date the tenant\n"
    "surrenders the premises."
)
STATUTE_92_056 = (
    "Sec. 92.056. LANDLORD LIABILITY AND TENANT REMEDIES.\n"
    "(b) A landlord is liable to a tenant if the tenant has given the landlord notice\n"
    "to repair or remedy a condition that materially affects the physical health or\n"
    "safety of an ordinary tenant."
)


def _write_statute_md(
    path: Path,
    *,
    citation: str,
    source_url: str,
    body: str,
    date_fetched: str = "2026-12-01",
    collected_by: str = "reviewer",
) -> str:
    sha = hashlib.sha256(body.encode("utf-8")).hexdigest()
    front = yaml.safe_dump(
        {
            "citation": citation,
            "source_url": source_url,
            "date_fetched": date_fetched,
            "sha256": sha,
            "collected_by": collected_by,
        },
        sort_keys=False,
    ).strip()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"---\n{front}\n---\n\n{body}\n", encoding="utf-8")
    return sha


def _make_fake_tx_pack(tmp_path: Path) -> tuple[Path, str, str]:
    """Create a self-contained fake pack in tmp_path with fake TX statutes and rules."""
    pack_dir = tmp_path / "pack"
    shutil.copytree(SAMPLE_DIR / "prompts", pack_dir / "prompts")
    (pack_dir / "rules").mkdir(parents=True)

    manifest = yaml.safe_load((SAMPLE_DIR / "pack.yaml").read_text(encoding="utf-8"))
    manifest["jurisdictions"] = {"TX": "Texas"}
    (pack_dir / "pack.yaml").write_text(
        yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8"
    )

    url_103 = "https://statutes.fake.tx.gov/PR.92.103"
    url_056 = "https://statutes.fake.tx.gov/PR.92.056"
    _write_statute_md(
        pack_dir / "statutes" / "TX" / "prop-92.103.md",
        citation="Tex. Prop. Code § 92.103",
        source_url=url_103,
        body=STATUTE_92_103,
    )
    _write_statute_md(
        pack_dir / "statutes" / "TX" / "prop-92.056.md",
        citation="Tex. Prop. Code § 92.056",
        source_url=url_056,
        body=STATUTE_92_056,
    )

    # Initial unconfirmed rules: TX.001 will be updated, TX.002 will be retired on import.
    initial_rules = [
        {
            "id": "us-lease.TX.001",
            "text": "Old draft deposit rule.",
            "citation": "Tex. Prop. Code § 92.103",
            "clause_types": ["deposit"],
            "statute_refs": ["TX/prop-92.103"],
            "applies_to": ["renter", "landlord"],
        },
        {
            "id": "us-lease.TX.002",
            "text": "Old unverified rule to be retired.",
            "citation": "Tex. Prop. Code § 92.056",
            "clause_types": ["repairs"],
            "statute_refs": ["TX/prop-92.056"],
            "applies_to": ["renter", "landlord"],
        },
    ]
    (pack_dir / "rules" / "TX.yaml").write_text(
        yaml.safe_dump(initial_rules, sort_keys=False), encoding="utf-8"
    )
    return pack_dir, url_103, url_056


def _write_rewrite_file(path: Path, rules: list[dict[str, Any]]) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump(rules, sort_keys=False), encoding="utf-8")
    return path


def test_schema_loads_old_packs_and_new_fields_with_statute_front_matter(tmp_path: Path) -> None:
    # Existing sample pack still loads cleanly.
    sample = load_pack(SAMPLE_DIR)
    assert len(sample.rules_for("CA")) == 11

    pack_dir, url_103, _ = _make_fake_tx_pack(tmp_path)
    pack = load_pack(pack_dir)
    doc = pack.statutes["TX/prop-92.103"]
    assert doc.source_url == url_103
    assert doc.sha256 == hashlib.sha256(STATUTE_92_103.encode("utf-8")).hexdigest()
    assert doc.collected_by == "reviewer"
    assert doc.filename == "prop-92.103.md"
    assert pack.rules_for("TX")[0].status == "not_confirmed"


def test_importer_refuses_missing_approval_bad_quote_missing_file_and_traversal(
    tmp_path: Path,
) -> None:
    pack_dir, _, _ = _make_fake_tx_pack(tmp_path)
    before_yaml = (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8")

    valid_rewrite = _write_rewrite_file(
        tmp_path / "rewrite" / "TX-final-rules.yaml",
        [
            {
                "id": "us-lease.TX.001",
                "plain": "Deposits must be returned within 30 days.",
                "text": "Landlord must refund a security deposit within 30 days of surrender.",
                "citation": "Tex. Prop. Code § 92.103",
                "statute_refs": ["prop-92.103.md"],
                "quotes": [
                    {
                        "file": "prop-92.103.md",
                        # Extra spaces vs multi-line in statute -> whitespace-collapsed match
                        "quote": "the landlord shall refund a security   deposit to the tenant",
                    }
                ],
                "note": "Checked against Sec. 92.103(a).",
            }
        ],
    )

    # 1. Missing --approved-by -> refused.
    with pytest.raises(RuleImportError, match="approved-by"):
        import_rules_for_place(
            valid_rewrite,
            place="TX",
            approved_by="",
            approved_on="2026-12-01",
            pack_path=pack_dir,
        )

    # 2. Quote not in statute file -> refused.
    bad_quote = _write_rewrite_file(
        tmp_path / "rewrite" / "bad-quote.yaml",
        [
            {
                "id": "us-lease.TX.001",
                "text": "Rule text.",
                "citation": "Tex. Prop. Code § 92.103",
                "statute_refs": ["prop-92.103.md"],
                "quotes": [{"file": "prop-92.103.md", "quote": "within 14 days of move-out"}],
            }
        ],
    )
    with pytest.raises(RuleImportError, match="exact substring"):
        import_rules_for_place(
            bad_quote,
            place="TX",
            approved_by="owner",
            approved_on="2026-12-01",
            pack_path=pack_dir,
        )

    # 3. Missing statute_ref file -> refused.
    missing_ref = _write_rewrite_file(
        tmp_path / "rewrite" / "missing-ref.yaml",
        [
            {
                "id": "us-lease.TX.001",
                "text": "Rule text.",
                "citation": "Tex. Prop. Code § 92.999",
                "statute_refs": ["prop-92.999.md"],
                "quotes": [
                    {
                        "file": "prop-92.103.md",
                        "quote": "the landlord shall refund a security deposit",
                    }
                ],
            }
        ],
    )
    with pytest.raises(RuleImportError, match="does not exist"):
        import_rules_for_place(
            missing_ref,
            place="TX",
            approved_by="owner",
            approved_on="2026-12-01",
            pack_path=pack_dir,
        )

    # 4. Path traversal -> refused.
    traversal = _write_rewrite_file(
        tmp_path / "rewrite" / "traversal.yaml",
        [
            {
                "id": "us-lease.TX.001",
                "text": "Rule text.",
                "citation": "Tex. Prop. Code § 92.103",
                "statute_refs": ["../CA/civ-1950.5.md"],
                "quotes": [],
            }
        ],
    )
    with pytest.raises(RuleImportError, match="Invalid statute file"):
        import_rules_for_place(
            traversal,
            place="TX",
            approved_by="owner",
            approved_on="2026-12-01",
            pack_path=pack_dir,
        )

    # None of the refused runs modified rules/TX.yaml.
    assert (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8") == before_yaml


def test_importer_dry_run_and_apply_confirm_rules_and_retire_omitted(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    pack_dir, url_103, url_056 = _make_fake_tx_pack(tmp_path)
    before_yaml = (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8")

    rewrite_file = _write_rewrite_file(
        tmp_path / "rewrite" / "TX-final-rules.yaml",
        [
            {
                "id": "us-lease.TX.001",
                "plain": "Deposit must be returned within 30 days.",
                "text": "The landlord must refund the security deposit within 30 days.",
                "citation": "Tex. Prop. Code § 92.103",
                "statute_refs": ["prop-92.103.md"],
                "quotes": [
                    {
                        "file": "prop-92.103.md",
                        "quote": (
                            "the landlord shall refund a security deposit to the tenant "
                            "on or before the 30th day after the date the tenant surrenders"
                        ),
                    }
                ],
                "note": "Verified from Sec. 92.103(a).",
            },
            {
                "id": "us-lease.TX.003",
                "plain": "Landlord must fix health and safety hazards after notice.",
                "text": "A landlord is liable after notice to repair health or safety conditions.",
                "citation": "Tex. Prop. Code § 92.056",
                "clause_types": ["repairs"],
                "statute_refs": ["prop-92.056.md"],
                "quotes": [
                    {
                        "file": "prop-92.056.md",
                        "quote": (
                            "repair or remedy a condition that materially affects the "
                            "physical health or safety of an ordinary tenant."
                        ),
                    }
                ],
                "note": "Added from Sec. 92.056(b).",
            },
        ],
    )

    # Dry run via CLI prints planned changes without writing anything.
    rc_dry = run_cli(
        [
            "rules",
            "import",
            str(rewrite_file),
            "--place",
            "TX",
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-01",
            "--pack-path",
            str(pack_dir),
            "--dry-run",
        ]
    )
    assert rc_dry == 0
    out_dry = capsys.readouterr().out
    assert "[DRY RUN] TX:" in out_dry
    assert "us-lease.TX.003" in out_dry
    assert "us-lease.TX.001" in out_dry
    assert "us-lease.TX.002" in out_dry
    assert (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8") == before_yaml

    # Real import via CLI applies updates and retires TX.002.
    rc = run_cli(
        [
            "rules",
            "import",
            str(rewrite_file),
            "--place",
            "TX",
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-01",
            "--pack-path",
            str(pack_dir),
            "--no-audit",
        ]
    )
    assert rc == 0

    reloaded = load_pack(pack_dir)
    by_id = {r.id: r for r in reloaded.rules_for("TX")}
    assert by_id["us-lease.TX.001"].status == "confirmed"
    assert by_id["us-lease.TX.001"].is_confirmed is True
    assert by_id["us-lease.TX.001"].last_checked == date(2026, 12, 1)
    assert by_id["us-lease.TX.001"].approved_by == "owner"
    assert by_id["us-lease.TX.001"].plain == "Deposit must be returned within 30 days."
    assert by_id["us-lease.TX.001"].source_url == url_103
    assert by_id["us-lease.TX.001"].clause_types == ["deposit"]  # preserved from prior TX.yaml
    assert len(by_id["us-lease.TX.001"].quotes) == 1
    assert by_id["us-lease.TX.001"].quotes[0].file == "prop-92.103.md"

    assert by_id["us-lease.TX.003"].status == "confirmed"
    assert by_id["us-lease.TX.003"].source_url == url_056
    assert by_id["us-lease.TX.003"].clause_types == ["repairs"]

    # Omitted TX.002 became retired and inactive.
    assert by_id["us-lease.TX.002"].status == "retired"
    assert by_id["us-lease.TX.002"].retired is True
    assert by_id["us-lease.TX.002"].is_inactive is True
    assert [r.id for r in reloaded.active_rules_for("TX")] == [
        "us-lease.TX.001",
        "us-lease.TX.003",
    ]


def test_confirmed_only_filters_unconfirmed_rules_and_api_returns_quotes_and_source_url(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pack_dir, url_103, _ = _make_fake_tx_pack(tmp_path)

    # Import only TX.001 so TX.001 is confirmed; then add a not_confirmed deposit rule TX.004.
    rewrite_file = _write_rewrite_file(
        tmp_path / "rewrite" / "TX-final-rules.yaml",
        [
            {
                "id": "us-lease.TX.001",
                "plain": "Deposit must be returned within 30 days.",
                "text": "The landlord must refund the security deposit within 30 days.",
                "citation": "Tex. Prop. Code § 92.103",
                "clause_types": ["deposit"],
                "statute_refs": ["prop-92.103.md"],
                "quotes": [
                    {
                        "file": "prop-92.103.md",
                        "quote": "the landlord shall refund a security deposit to the tenant",
                    }
                ],
            }
        ],
    )
    import_rules_for_place(
        rewrite_file,
        place="TX",
        approved_by="owner",
        approved_on="2026-12-01",
        pack_path=pack_dir,
        no_audit=True,
    )
    # Add an unconfirmed rule on the same clause_type ("deposit").
    rules_path = pack_dir / "rules" / "TX.yaml"
    rows = yaml.safe_load(rules_path.read_text(encoding="utf-8"))
    rows.append(
        {
            "id": "us-lease.TX.004",
            "text": "Unconfirmed deposit rule.",
            "citation": "Tex. Prop. Code § 92.103",
            "clause_types": ["deposit"],
            "statute_refs": ["TX/prop-92.103"],
            "status": "not_confirmed",
            "applies_to": ["renter", "landlord"],
        }
    )
    rules_path.write_text(yaml.safe_dump(rows, sort_keys=False), encoding="utf-8")
    pack = load_pack(pack_dir)

    clause = Clause(
        clause_type="deposit",
        label="Deposit Refund",
        value="60 days",
        original_quote="Landlord will return the security deposit within 60 days after move-out.",
    )

    # Fail-closed default: unset CONFIRMED_ONLY -> ONLY confirmed TX.001 is retrieved.
    monkeypatch.delenv("CONFIRMED_ONLY", raising=False)
    from engine.retrieval import base as retrieval_base
    from engine.retrieval import factory as retrieval_factory

    assert retrieval_factory.is_confirmed_only is retrieval_base.is_confirmed_only
    assert retrieval_base.is_confirmed_only() is True
    retriever_default = InMemoryRuleRetriever(pack)
    assert {hit.rule.id for hit in retriever_default.retrieve(clause, "TX")} == {"us-lease.TX.001"}
    assert PgVectorRuleRetriever(pack)._only_confirmed() is True

    # Empty or unrecognized CONFIRMED_ONLY values also fail closed (True).
    for bad_val in ("", "   ", "maybe", "flase", "2"):
        monkeypatch.setenv("CONFIRMED_ONLY", bad_val)
        assert retrieval_base.is_confirmed_only() is True
        assert InMemoryRuleRetriever(pack)._only_confirmed() is True
        assert PgVectorRuleRetriever(pack)._only_confirmed() is True

    # Explicit CONFIRMED_ONLY=false -> both TX.001 and TX.004 retrieved.
    for false_val in ("false", "0", "no", "off", "FALSE"):
        monkeypatch.setenv("CONFIRMED_ONLY", false_val)
        assert retrieval_base.is_confirmed_only() is False
        assert InMemoryRuleRetriever(pack)._only_confirmed() is False
        assert PgVectorRuleRetriever(pack)._only_confirmed() is False
    monkeypatch.setenv("CONFIRMED_ONLY", "false")
    retriever_all = InMemoryRuleRetriever(pack)
    ids_all = {hit.rule.id for hit in retriever_all.retrieve(clause, "TX")}
    assert ids_all == {"us-lease.TX.001", "us-lease.TX.004"}

    # Explicit CONFIRMED_ONLY=true -> ONLY confirmed TX.001 is retrieved.
    monkeypatch.setenv("CONFIRMED_ONLY", "true")
    retriever_confirmed = InMemoryRuleRetriever(pack)
    ids_confirmed = {hit.rule.id for hit in retriever_confirmed.retrieve(clause, "TX")}
    assert ids_confirmed == {"us-lease.TX.001"}

    # PgVectorRuleRetriever._only_confirmed also honors CONFIRMED_ONLY.
    pg_ret = PgVectorRuleRetriever(pack)
    assert pg_ret._only_confirmed() is True

    # End-to-end POST /v1/scans carries quotes and source_url through the API response.
    lease_text = (
        "RESIDENTIAL LEASE AGREEMENT — TEXAS\n"
        "Monthly rent is $1,800 due on the 1st of each month.\n"
        "Landlord will return the security deposit within 60 days after move-out.\n"
        + ("Standard terms apply. " * 20)
    )

    def fake_handler(
        messages: list[Message], json_schema: dict[str, Any] | None
    ) -> dict[str, Any]:
        props = set((json_schema or {}).get("properties", {}))
        user_text = messages[-1].content if messages else ""
        if "is_target_contract" in props:
            return {
                "is_target_contract": True,
                "detected_contract_type": "residential lease",
                "detected_jurisdiction": "TX",
                "clause_types": ["deposit"],
                "suspected_prompt_injection": False,
                "notes": "Texas lease.",
            }
        if "clauses" in props:
            return {
                "clauses": [
                    {
                        "clause_type": "deposit",
                        "label": "Deposit Refund",
                        "value": "60 days",
                        "original_quote": (
                            "Landlord will return the security deposit within 60 days "
                            "after move-out."
                        ),
                    }
                ]
            }
        if "findings" in props:
            # Verify unconfirmed TX.004 was NOT passed to Analyse under CONFIRMED_ONLY=true.
            assert "us-lease.TX.004" not in user_text
            assert "us-lease.TX.001" in user_text
            return {
                "findings": [
                    {
                        "rule_id": "us-lease.TX.001",
                        "title": "Deposit refund period exceeds 30 days",
                        "explanation": (
                            "Texas law generally requires deposit return within 30 days."
                        ),
                        "citation": "Tex. Prop. Code § 92.103",
                        "severity_signal": 0.9,
                        "conflicts_with_rule": True,
                        "is_omission_only": False,
                    }
                ]
            }
        if "supported" in props:
            return {
                "supported": True,
                "conflicts_with_rule": True,
                "is_omission_only": False,
                "reason": "60 days exceeds 30 days.",
            }
        return {
            "summary": "One deposit timing issue was found.",
            "missing_protections": {"renter": [], "landlord": []},
            "questions": ["Can the deposit return period be updated to 30 days?"],
            "parent_considerations": None,
        }

    app = create_app(pack=pack, llm=FakeLLM(handler=fake_handler))
    client = TestClient(app)

    resp = client.post(
        "/v1/scans",
        files={"file": ("lease.txt", lease_text.encode("utf-8"), "text/plain")},
        data={"intake": json.dumps({"state": "TX"})},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["potential_issues"]) == 1
    issue = body["potential_issues"][0]
    assert issue["rule_id"] == "us-lease.TX.001"
    assert issue["source_url"] == url_103
    assert issue["quotes"] == [
        {
            "file": "prop-92.103.md",
            "quote": "the landlord shall refund a security deposit to the tenant",
        }
    ]
    assert issue["rule_verification"] == "confirmed"
    assert issue["verification_note"] is None

    # GET /v1/coverage reflects confirmed, not_confirmed, retired, and last_checked.
    cov = client.get("/v1/coverage")
    assert cov.status_code == 200
    tx_cov = cov.json()["jurisdictions"][0]
    assert tx_cov["confirmed"] == 1
    assert tx_cov["not_confirmed"] == 1
    assert tx_cov["retired"] == 1
    assert tx_cov["last_checked"] == "2026-12-01"


def test_day11_check_uses_statute_sha256_and_downgrades_affected_rules_to_not_confirmed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pack_dir, url_103, url_056 = _make_fake_tx_pack(tmp_path)

    # Import two confirmed rules: TX.001 depends on prop-92.103.md, TX.003 on prop-92.056.md.
    rewrite_file = _write_rewrite_file(
        tmp_path / "rewrite" / "TX-final-rules.yaml",
        [
            {
                "id": "us-lease.TX.001",
                "plain": "Deposit must be returned within 30 days.",
                "text": "The landlord must refund the security deposit within 30 days.",
                "citation": "Tex. Prop. Code § 92.103",
                "clause_types": ["deposit"],
                "statute_refs": ["prop-92.103.md"],
                "quotes": [
                    {
                        "file": "prop-92.103.md",
                        "quote": "the landlord shall refund a security deposit to the tenant",
                    }
                ],
            },
            {
                "id": "us-lease.TX.003",
                "plain": "Landlord must repair health and safety hazards.",
                "text": "Landlord is liable after notice to repair health or safety hazards.",
                "citation": "Tex. Prop. Code § 92.056",
                "clause_types": ["repairs"],
                "statute_refs": ["prop-92.056.md"],
                "quotes": [
                    {
                        "file": "prop-92.056.md",
                        "quote": "materially affects the physical health or safety",
                    }
                ],
            },
        ],
    )
    import_rules_for_place(
        rewrite_file,
        place="TX",
        approved_by="owner",
        approved_on="2026-12-01",
        pack_path=pack_dir,
        no_audit=True,
    )

    # Note: no pre-existing sources.yaml; check_sources reads sha256 & source_url directly
    # from the statute files' own front matter!
    assert not (pack_dir / "sources.yaml").exists()

    amended_92_103 = (
        "<html><body><p>Sec. 92.103. OBLIGATION TO REFUND. "
        "The landlord shall refund a security deposit on or before the 15th day "
        "after the tenant surrenders the premises.</p></body></html>"
    )
    unchanged_92_056_html = f"<html><body><p>{STATUTE_92_056}</p></body></html>"

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if str(request.url) == url_103:
            return httpx.Response(200, text=amended_92_103)
        if str(request.url) == url_056:
            return httpx.Response(200, text=unchanged_92_056_html)
        return httpx.Response(404)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        report = check_sources(
            pack_dir,
            client=client,
            delay_seconds=0.0,
            today=date(2026, 12, 2),
        )

    assert report.changed == 1
    assert report.unchanged == 1
    assert report.unreachable == 0
    assert report.downgraded_rules == ["us-lease.TX.001"]

    # Reload pack: TX.001 is now not_confirmed; TX.003 stays confirmed; TX.002 stays retired.
    reloaded = load_pack(pack_dir)
    by_id = {r.id: r for r in reloaded.rules_for("TX")}
    assert by_id["us-lease.TX.001"].status == "not_confirmed"
    assert by_id["us-lease.TX.001"].is_confirmed is False
    assert by_id["us-lease.TX.003"].status == "confirmed"
    assert by_id["us-lease.TX.003"].is_confirmed is True
    assert by_id["us-lease.TX.002"].status == "retired"

    # Under CONFIRMED_ONLY=true, downgraded TX.001 is immediately excluded from retrieval.
    monkeypatch.setenv("CONFIRMED_ONLY", "true")
    retriever = InMemoryRuleRetriever(reloaded)
    deposit_clause = Clause(
        clause_type="deposit",
        label="Deposit",
        value="60 days",
        original_quote="Deposit returned in 60 days.",
    )
    assert retriever.retrieve(deposit_clause, "TX") == []


def test_importer_refuses_active_rule_with_no_statute_and_no_quote(tmp_path: Path) -> None:
    """An active rule with no exact statute quote must never be imported as confirmed."""
    pack_dir, _, _ = _make_fake_tx_pack(tmp_path)
    before_yaml = (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8")
    unsupported = _write_rewrite_file(
        tmp_path / "rewrite" / "no-law.yaml",
        [
            {
                "id": "us-lease.TX.001",
                "text": "Landlord may keep the whole deposit for any reason.",
                "citation": "Tex. Prop. Code § 92.103",
            }
        ],
    )
    with pytest.raises(RuleImportError, match="no supporting quotes"):
        import_rules_for_place(
            unsupported,
            place="TX",
            approved_by="Reviewer",
            approved_on="2026-12-03",
            pack_path=pack_dir,
            database_url="",
        )
    assert (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8") == before_yaml
