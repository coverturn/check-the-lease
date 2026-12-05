"""Tests for DB-computed coverage, coverage.json, import-dir, Spanish/gaps fields, and daily check.

All HTTP interactions use ``httpx.MockTransport`` (zero real network calls).
"""

from __future__ import annotations

import hashlib
import json
import shutil
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml
from fastapi.testclient import TestClient

from engine.app.main import create_app
from engine.cli import run_cli
from engine.db.coverage import get_coverage_from_db
from engine.llm import FakeLLM, Message
from engine.packs import (
    export_coverage_json,
    import_rules_for_place,
    load_pack,
)
from scripts.law import PoliteHttpClient
from scripts.law.__main__ import run_law_cli
from scripts.law.http import write_statute_file

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_DIR = REPO_ROOT / "packs" / "sample"

TX_STATUTE_103 = (
    "Sec. 92.103. OBLIGATION TO REFUND.\n"
    "(a) The landlord shall refund a security deposit to the tenant on or before "
    "the 30th day after the date the tenant surrenders the premises."
)
CA_STATUTE_1950 = (
    "Section 1950.5. SECURITY DEPOSITS.\n"
    "(g) No later than 21 calendar days after the tenant has vacated the premises, "
    "the landlord shall furnish the tenant with an itemized statement."
)


def _make_two_place_pack(tmp_path: Path) -> tuple[Path, str, str]:
    pack_dir = tmp_path / "pack"
    shutil.copytree(SAMPLE_DIR / "prompts", pack_dir / "prompts")
    (pack_dir / "rules").mkdir(parents=True)

    manifest = yaml.safe_load((SAMPLE_DIR / "pack.yaml").read_text(encoding="utf-8"))
    manifest["jurisdictions"] = {"CA": "California", "TX": "Texas"}
    (pack_dir / "pack.yaml").write_text(
        yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8"
    )

    url_tx = "https://statutes.example.gov/tx/92.103"
    url_ca = "https://statutes.example.gov/ca/1950.5"
    write_statute_file(
        pack_dir / "statutes" / "TX" / "prop-92.103.md",
        citation="Tex. Prop. Code § 92.103",
        source_url=url_tx,
        text=TX_STATUTE_103,
        collected_by="reviewer",
        date_fetched=date(2026, 12, 1),
    )
    write_statute_file(
        pack_dir / "statutes" / "CA" / "civ-1950.5.md",
        citation="Cal. Civ. Code § 1950.5",
        source_url=url_ca,
        text=CA_STATUTE_1950,
        collected_by="reviewer",
        date_fetched=date(2026, 12, 1),
    )

    # Old-style rules without plain_es / full_es / gaps still load cleanly.
    (pack_dir / "rules" / "TX.yaml").write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "text": "Old draft deposit rule.",
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["TX/prop-92.103"],
                },
                {
                    "id": "us-lease.TX.002",
                    "text": "Old rule to be retired.",
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["TX/prop-92.103"],
                },
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    (pack_dir / "rules" / "CA.yaml").write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.CA.001",
                    "text": "Old CA deposit rule.",
                    "citation": "Cal. Civ. Code § 1950.5",
                    "clause_types": ["deposit"],
                    "statute_refs": ["CA/civ-1950.5"],
                }
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    return pack_dir, url_tx, url_ca


def test_spanish_fields_and_gaps_flow_through_import_export_and_findings_api(
    tmp_path: Path,
) -> None:
    pack_dir, url_tx, _ = _make_two_place_pack(tmp_path)

    # Verify old rows without plain_es / full_es / gaps still load.
    initial_pack = load_pack(pack_dir)
    old_rule = initial_pack.rules_for("TX")[0]
    assert old_rule.plain_es is None
    assert old_rule.full_es is None
    assert old_rule.gaps == []

    rewrite = tmp_path / "TX-final-rules.yaml"
    rewrite.write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "plain": "Deposit must be returned within 30 days.",
                    "plain_es": "El depósito debe devolverse dentro de 30 días.",
                    "text": "Landlord must refund a security deposit within 30 days.",
                    "full_es": "El arrendador debe devolver el depósito en un plazo de 30 días.",
                    "gaps": [
                        "Requires tenant forwarding address under Sec. 92.107.",
                        "Local city ordinances not covered.",
                    ],
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["prop-92.103.md"],
                    "quotes": [
                        {
                            "file": "prop-92.103.md",
                            "quote": "The landlord shall refund a security deposit to the tenant",
                        }
                    ],
                }
            ],
            sort_keys=False,
            allow_unicode=True,
        ),
        encoding="utf-8",
    )

    import_rules_for_place(
        rewrite,
        place="TX",
        approved_by="owner",
        approved_on="2026-12-01",
        pack_path=pack_dir,
        no_audit=True,
    )

    reloaded = load_pack(pack_dir)
    by_id = {r.id: r for r in reloaded.rules_for("TX")}
    r1 = by_id["us-lease.TX.001"]
    assert r1.plain_es == "El depósito debe devolverse dentro de 30 días."
    assert r1.full_es == "El arrendador debe devolver el depósito en un plazo de 30 días."
    assert r1.gaps == [
        "Requires tenant forwarding address under Sec. 92.107.",
        "Local city ordinances not covered.",
    ]
    # Retired old row keeps working with empty defaults.
    assert by_id["us-lease.TX.002"].status == "retired"
    assert by_id["us-lease.TX.002"].plain_es is None
    assert by_id["us-lease.TX.002"].gaps == []

    # Export carries plain_es, full_es, gaps and writes coverage.json alongside TX.json.
    out_dir = tmp_path / "exports"
    rc = run_cli(
        [
            "rules",
            "export",
            "--place",
            "ALL",
            "--pack-path",
            str(pack_dir),
            "--out-dir",
            str(out_dir),
        ]
    )
    assert rc == 0
    tx_json = json.loads((out_dir / "TX.json").read_text(encoding="utf-8"))
    exp_r1 = tx_json["rules"][0]
    assert exp_r1["plain_es"] == "El depósito debe devolverse dentro de 30 días."
    assert exp_r1["full_es"] == "El arrendador debe devolver el depósito en un plazo de 30 días."
    assert exp_r1["gaps"] == [
        "Requires tenant forwarding address under Sec. 92.107.",
        "Local city ordinances not covered.",
    ]

    cov_json = json.loads((out_dir / "coverage.json").read_text(encoding="utf-8"))
    assert cov_json["places_with_confirmed_rules"] == 1
    assert cov_json["confirmed"] == 1
    assert cov_json["not_confirmed"] == 1
    assert cov_json["retired"] == 1
    by_place = {p["code"]: p for p in cov_json["places"]}
    assert by_place["TX"]["confirmed"] == 1
    assert by_place["TX"]["retired"] == 1
    assert by_place["TX"]["last_checked"] == "2026-12-01"
    assert by_place["CA"]["confirmed"] == 0
    assert by_place["CA"]["not_confirmed"] == 1

    # Findings API (/v1/scans) carries plain_es, full_es, gaps, quotes, source_url.
    lease_quote = "Landlord will return the security deposit within 90 days after move-out."
    lease_text = (
        "RESIDENTIAL LEASE AGREEMENT\n"
        "Property: 400 Congress Ave, Austin, TX 78701.\n"
        "Monthly Rent: $1,800 per month.\n"
        f"Security Deposit: {lease_quote}\n"
        "Term: 12 months starting January 1, 2027.\n"
    )

    def responder(
        _messages: list[Message], schema: dict[str, Any] | None
    ) -> dict[str, Any]:
        props = (schema or {}).get("properties", {})
        if "is_target_contract" in props:
            return {
                "is_target_contract": True,
                "detected_contract_type": "residential lease",
                "detected_jurisdiction": "TX",
                "clause_types": ["deposit"],
                "suspected_prompt_injection": False,
                "notes": "",
            }
        if "clauses" in props:
            return {
                "clauses": [
                    {
                        "clause_type": "deposit",
                        "label": "Security Deposit Return",
                        "value": "90 days",
                        "original_quote": lease_quote,
                    }
                ]
            }
        if "findings" in props:
            return {
                "findings": [
                    {
                        "rule_id": "us-lease.TX.001",
                        "title": "Deposit refund window exceeds 30 days",
                        "explanation": "Texas law requires deposit refund within 30 days.",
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
                "reason": "Direct 90-day conflict.",
            }
        return {
            "summary": "One deposit timing issue was found.",
            "missing_protections": {"renter": [], "landlord": []},
            "questions": ["Will the landlord shorten deposit return to 30 days?"],
            "parent_considerations": None,
        }

    app = create_app(pack=reloaded, llm=FakeLLM(handler=responder))
    client = TestClient(app)
    resp = client.post(
        "/v1/scans",
        files={"file": ("lease.txt", lease_text.encode("utf-8"), "text/plain")},
        data={"state": "TX", "language": "es"},
    )
    assert resp.status_code == 200
    issue = resp.json()["potential_issues"][0]
    assert issue["rule_id"] == "us-lease.TX.001"
    assert issue["source_url"] == url_tx
    assert issue["plain_es"] == "El depósito debe devolverse dentro de 30 días."
    assert issue["full_es"] == "El arrendador debe devolver el depósito en un plazo de 30 días."
    assert issue["gaps"] == [
        "Requires tenant forwarding address under Sec. 92.107.",
        "Local city ordinances not covered.",
    ]


def test_batch_import_dir_dry_run_refusals_and_real_run_per_place_approval_guard(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    pack_dir, _, _ = _make_two_place_pack(tmp_path)
    before_tx = (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8")
    before_ca = (pack_dir / "rules" / "CA.yaml").read_text(encoding="utf-8")

    rewrite_dir = tmp_path / "rewrite"
    rewrite_dir.mkdir()
    (rewrite_dir / "TX-final-rules.yaml").write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "text": "Deposit refunded within 30 days.",
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["prop-92.103.md"],
                    "quotes": [
                        {
                            "file": "prop-92.103.md",
                            "quote": "The landlord shall refund a security deposit to the tenant",
                        }
                    ],
                }
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    (rewrite_dir / "CA-final-rules.yaml").write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.CA.001",
                    "text": "Deposit itemized within 21 days.",
                    "citation": "Cal. Civ. Code § 1950.5",
                    "clause_types": ["deposit"],
                    "statute_refs": ["civ-1950.5.md"],
                    "quotes": [
                        {
                            "file": "civ-1950.5.md",
                            "quote": "No later than 21 calendar days after the tenant has vacated",
                        }
                    ],
                },
                {
                    "id": "us-lease.CA.002",
                    "text": "Rule with invented quote.",
                    "citation": "Cal. Civ. Code § 1950.5",
                    "clause_types": ["deposit"],
                    "statute_refs": ["civ-1950.5.md"],
                    "quotes": [{"file": "civ-1950.5.md", "quote": "within 3 business days"}],
                },
                {
                    "id": "us-lease.CA.003",
                    "text": "Rule referencing missing statute file.",
                    "citation": "Cal. Civ. Code § 1954",
                    "clause_types": ["entry"],
                    "statute_refs": ["civ-1954.md"],
                    "quotes": [{"file": "civ-1954.md", "quote": "24 hours notice"}],
                },
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )

    # 1) --dry-run with no approver: refuses every place for missing approver + prints reasons.
    capsys.readouterr()
    rc_no_approver = run_cli(
        ["rules", "import-dir", str(rewrite_dir), "--dry-run", "--pack-path", str(pack_dir)]
    )
    out = capsys.readouterr().out
    assert rc_no_approver == 1
    assert "CA: would import 0, refused 3" in out
    assert "no approver" in out
    assert "TX: would import 0, refused 1" in out
    assert (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8") == before_tx
    assert (pack_dir / "rules" / "CA.yaml").read_text(encoding="utf-8") == before_ca

    # 2) --dry-run with approver: one line per place showing exact would import N, refused M.
    capsys.readouterr()
    rc_dry = run_cli(
        [
            "rules",
            "import-dir",
            str(rewrite_dir),
            "--dry-run",
            "--pack-path",
            str(pack_dir),
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-01",
        ]
    )
    out_dry = capsys.readouterr().out
    assert rc_dry == 1
    assert "CA: would import 1, refused 2" in out_dry
    assert "exact substring" in out_dry
    assert "does not exist" in out_dry
    assert "TX: would import 1, refused 0" in out_dry
    assert (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8") == before_tx

    # 3) Real run WITHOUT approvals -> refused, zero files changed.
    capsys.readouterr()
    rc_real_no_approval = run_cli(
        ["rules", "import-dir", str(rewrite_dir), "--pack-path", str(pack_dir)]
    )
    assert rc_real_no_approval == 1
    assert "Refused" in capsys.readouterr().err
    assert (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8") == before_tx

    # 4) Real multi-place run with only global --approved-by/--approved-on -> refused.
    capsys.readouterr()
    rc_real_global = run_cli(
        [
            "rules",
            "import-dir",
            str(rewrite_dir),
            "--pack-path",
            str(pack_dir),
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-01",
        ]
    )
    assert rc_real_global == 1
    assert "per place" in capsys.readouterr().err
    assert (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8") == before_tx

    # 5) Real run with per-place approvals YAML imports valid TX and refuses broken CA.
    approvals_file = tmp_path / "approvals.yaml"
    approvals_file.write_text(
        yaml.safe_dump(
            {
                "TX": {"approved_by": "owner", "approved_on": "2026-12-01"},
                "CA": {"approved_by": "owner", "approved_on": "2026-12-01"},
            }
        ),
        encoding="utf-8",
    )
    capsys.readouterr()
    rc_real_partial = run_cli(
        [
            "rules",
            "import-dir",
            str(rewrite_dir),
            "--pack-path",
            str(pack_dir),
            "--approvals",
            str(approvals_file),
            "--no-audit",
        ]
    )
    out_partial = capsys.readouterr().out
    assert rc_real_partial == 1
    assert "TX: imported 1, refused 0" in out_partial
    assert "CA: would import 1, refused 2" in out_partial
    reloaded = load_pack(pack_dir)
    assert {r.id: r.status for r in reloaded.rules_for("TX")}["us-lease.TX.001"] == "confirmed"
    assert (pack_dir / "rules" / "CA.yaml").read_text(encoding="utf-8") == before_ca


def test_daily_runner_exit_codes_report_only_and_explicit_apply_and_manual_workflow(
    tmp_path: Path,
) -> None:
    pack_dir, url_tx, url_ca = _make_two_place_pack(tmp_path)

    # Confirm TX.001 so we can verify report-only does NOT downgrade while --apply DOES downgrade.
    tx_rewrite = tmp_path / "TX-final-rules.yaml"
    tx_rewrite.write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "text": "Deposit refunded within 30 days.",
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["prop-92.103.md"],
                    "quotes": [
                        {
                            "file": "prop-92.103.md",
                            "quote": "The landlord shall refund a security deposit to the tenant",
                        }
                    ],
                }
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    import_rules_for_place(
        tx_rewrite,
        place="TX",
        approved_by="owner",
        approved_on="2026-12-01",
        pack_path=pack_dir,
        no_audit=True,
    )
    before_tx_yaml = (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8")

    # Case 0: nothing changed (even with HTML chrome/whitespace differences) -> exit 0.
    mode = {"tx": "same", "ca": "same"}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        url = str(request.url)
        if url == url_tx:
            if mode["tx"] == "same":
                return httpx.Response(
                    200, text=f"<html><body><p>{TX_STATUTE_103}</p></body></html>"
                )
            if mode["tx"] == "changed":
                return httpx.Response(
                    200,
                    text=(
                        "<html><body><p>Sec. 92.103. The landlord shall refund a security "
                        "deposit within 14 days after surrender.</p></body></html>"
                    ),
                )
            return httpx.Response(503, text="Service unavailable")
        if url == url_ca:
            if mode["ca"] == "same":
                return httpx.Response(
                    200, text=f"<html><body><p>{CA_STATUTE_1950}</p></body></html>"
                )
            return httpx.Response(503, text="Unavailable")
        return httpx.Response(404)

    report_0 = tmp_path / "daily-0.md"
    with PoliteHttpClient(
        client=httpx.Client(transport=httpx.MockTransport(handler)),
        delay_seconds=0.0,
        max_retries=0,
    ) as http:
        rc0 = run_law_cli(
            ["daily", "--pack", str(pack_dir), "--report", str(report_0)],
            http=http,
        )
    assert rc0 == 0
    md0 = report_0.read_text(encoding="utf-8")
    assert "| 2 | 2 | 0 | 0 | 0 |" in md0
    assert (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8") == before_tx_yaml

    # Case 1: TX source changed (report-only) -> exit 1, reports affected rule id, modifies NOTHING.
    mode["tx"] = "changed"
    report_1 = tmp_path / "daily-1.md"
    with PoliteHttpClient(
        client=httpx.Client(transport=httpx.MockTransport(handler)),
        delay_seconds=0.0,
        max_retries=0,
    ) as http:
        rc1 = run_law_cli(
            ["daily", "--pack", str(pack_dir), "--report", str(report_1)],
            http=http,
        )
    assert rc1 == 1
    md1 = report_1.read_text(encoding="utf-8")
    assert "us-lease.TX.001" in md1
    assert "report-only" in md1
    assert (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8") == before_tx_yaml
    assert not (pack_dir / "sources.yaml").exists()

    # Case 2: CA source unreachable -> exit 2, reports unreachable, modifies NOTHING.
    mode["ca"] = "down"
    report_2 = tmp_path / "daily-2.md"
    with PoliteHttpClient(
        client=httpx.Client(transport=httpx.MockTransport(handler)),
        delay_seconds=0.0,
        max_retries=0,
    ) as http:
        rc2 = run_law_cli(
            ["daily", "--pack", str(pack_dir), "--report", str(report_2)],
            http=http,
        )
    assert rc2 == 2
    md2 = report_2.read_text(encoding="utf-8")
    assert "## Unreachable (1)" in md2
    assert "CA/civ-1950.5" in md2
    assert (pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8") == before_tx_yaml

    # Case 3: explicit --apply invokes Day-11 downgrade path and marks TX.001 not_confirmed.
    mode["ca"] = "same"
    report_apply = tmp_path / "daily-apply.md"
    with PoliteHttpClient(
        client=httpx.Client(transport=httpx.MockTransport(handler)),
        delay_seconds=0.0,
        max_retries=0,
    ) as http:
        rc_apply = run_law_cli(
            ["daily", "--pack", str(pack_dir), "--report", str(report_apply), "--apply"],
            http=http,
        )
    assert rc_apply == 1
    md_apply = report_apply.read_text(encoding="utf-8")
    assert "## Applied Downgrades" in md_apply
    assert "us-lease.TX.001" in md_apply
    reloaded = load_pack(pack_dir)
    assert {r.id: r.status for r in reloaded.rules_for("TX")}["us-lease.TX.001"] == "not_confirmed"

    # Manual-only GitHub Actions workflow check: workflow_dispatch ONLY, no schedule.
    wf_path = REPO_ROOT / ".github" / "workflows" / "law-daily-check.yml"
    wf_data = yaml.safe_load(wf_path.read_text(encoding="utf-8"))
    triggers = wf_data.get("on", wf_data.get(True))
    assert set(triggers.keys()) == {"workflow_dispatch"}
    assert "schedule" not in triggers


def test_coverage_endpoint_and_export_use_database_only_when_db_configured(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Prove GET /v1/coverage and coverage.json compute totals from DB rows, not pack YAML."""
    pack_dir, _, _ = _make_two_place_pack(tmp_path)
    pack = load_pack(pack_dir)  # Pack on disk has 0 confirmed rules.

    class _FakeCursor:
        def __init__(self) -> None:
            self._rows: list[tuple[Any, ...]] = []

        def __enter__(self) -> _FakeCursor:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

        def execute(self, query: str, _params: Any = None) -> None:
            sql = " ".join(query.split()).upper()
            if "FROM PACK_METADATA" in sql:
                self._rows = [("us-lease", "db-v99")]
            elif "FROM JURISDICTIONS" in sql:
                self._rows = [("CA", "California"), ("TX", "Texas")]
            elif "FROM RETIRED_RULES" in sql:
                self._rows = [("TX", "superseded")]
            elif "FROM RULES" in sql:
                self._rows = [
                    ("TX", "confirmed", "verified", "2026-12-01", "2026-12-01"),
                    ("TX", "confirmed", "verified", "2026-11-15", "2026-11-15"),
                    ("TX", "not_confirmed", "unverified", None, None),
                    ("CA", "not_confirmed", "unverified", None, None),
                ]
            else:
                self._rows = []

        def fetchone(self) -> tuple[Any, ...] | None:
            return self._rows[0] if self._rows else None

        def fetchall(self) -> list[tuple[Any, ...]]:
            return list(self._rows)

    class _FakeConn:
        def cursor(self) -> _FakeCursor:
            return _FakeCursor()

    @contextmanager
    def _fake_connect(_url: str | None = None, *, register_pgvector: bool = True) -> Any:
        assert register_pgvector is False
        yield _FakeConn()

    monkeypatch.setattr("engine.db.coverage.connect", _fake_connect)

    # 1) Direct DB helper check.
    summary = get_coverage_from_db("postgresql://fake/db", today=date(2026, 12, 1))
    assert summary.source == "database"
    assert summary.places_with_confirmed_rules == 1
    assert summary.confirmed == 2
    assert summary.not_confirmed == 2
    assert summary.retired == 1

    # 2) GET /v1/coverage with database_url returns DB counts, ignoring pack YAML counts.
    app = create_app(pack=pack, database_url="postgresql://fake/db")
    client = TestClient(app)
    resp = client.get("/v1/coverage")
    assert resp.status_code == 200
    body = resp.json()
    assert body["source"] == "database"
    assert body["pack_version"] == "db-v99"
    assert body["places_with_confirmed_rules"] == 1
    assert body["totals"]["places_with_confirmed_rules"] == 1
    assert body["totals"]["confirmed"] == 2
    assert body["totals"]["not_confirmed"] == 2
    assert body["totals"]["retired"] == 1
    by_code = {p["code"]: p for p in body["places"]}
    assert by_code["TX"]["confirmed"] == 2
    assert by_code["TX"]["not_confirmed"] == 1
    assert by_code["TX"]["retired"] == 1
    assert by_code["TX"]["last_checked"] == "2026-12-01"
    assert by_code["CA"]["confirmed"] == 0
    assert by_code["CA"]["last_checked"] is None

    # 3) coverage.json export computes from DB when database_url is given.
    cov_path, _ = export_coverage_json(
        out_dir=tmp_path / "db_exports",
        database_url="postgresql://fake/db",
        require_db=True,
    )
    cov_data = json.loads(cov_path.read_text(encoding="utf-8"))
    assert cov_data["source"] == "database"
    assert cov_data["places_with_confirmed_rules"] == 1
    assert cov_data["confirmed"] == 2
    assert cov_data["not_confirmed"] == 2
    assert cov_data["retired"] == 1
    assert hashlib.sha256(cov_path.read_bytes()).hexdigest()
