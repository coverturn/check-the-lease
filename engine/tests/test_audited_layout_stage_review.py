"""Tests for packs/audited layout, approval_stage + finalize, and review_by tracking.

Uses only the tiny synthetic fixture under ``engine/tests/fixtures/fake_audited``
(never touches any real ``packs/audited`` directory; zero real network calls).
"""

from __future__ import annotations

import json
import shutil
from contextlib import contextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import pytest
import yaml
from fastapi.testclient import TestClient

from engine.app.main import create_app
from engine.cli import run_cli
from engine.db.audit import RuleImportAuditEntry, diff_rules_against_db
from engine.db.coverage import get_coverage_from_pack
from engine.llm import FakeLLM, Message
from engine.packs import (
    COVERAGE_SCHEMA_PATH,
    PLACE_RULES_SCHEMA_PATH,
    import_rules_for_place,
    load_pack,
    validate_against_schema,
)
from scripts.law import (
    build_review_due_rules,
    build_tracker_rows,
    check_quotes,
    format_tracker_table,
)
from scripts.law.__main__ import run_law_cli

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_DIR = REPO_ROOT / "packs" / "sample"
FAKE_AUDITED_DIR = Path(__file__).resolve().parent / "fixtures" / "fake_audited"


def _make_empty_pack(tmp_path: Path) -> Path:
    pack_dir = tmp_path / "pack"
    shutil.copytree(SAMPLE_DIR / "prompts", pack_dir / "prompts")
    (pack_dir / "rules").mkdir(parents=True)
    manifest = yaml.safe_load((SAMPLE_DIR / "pack.yaml").read_text(encoding="utf-8"))
    manifest["jurisdictions"] = {"CA": "California", "TX": "Texas"}
    (pack_dir / "pack.yaml").write_text(
        yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8"
    )
    (pack_dir / "rules" / "CA.yaml").write_text("[]\n", encoding="utf-8")
    (pack_dir / "rules" / "TX.yaml").write_text("[]\n", encoding="utf-8")
    return pack_dir


def test_audited_layout_quotes_diff_import_and_import_dir_handle_beside_statutes_and_null_text(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    tx_rules_file = FAKE_AUDITED_DIR / "TX" / "final-rules.yaml"
    ca_rules_file = FAKE_AUDITED_DIR / "CA" / "final-rules.yaml"

    # 1) quotes check auto-discovers beside statutes/*.md, collapses whitespace, skips text: null.
    tx_q = check_quotes(tx_rules_file)
    assert tx_q.passed is True
    assert tx_q.total_quotes == 1
    assert tx_q.passed_quotes == 1

    assert run_law_cli(["quotes", "--rules-file", str(tx_rules_file)]) == 0
    assert run_law_cli(["quotes", "--rules-file", str(ca_rules_file)]) == 0

    # 2) rules diff treats text: null as retired against DB rows (read-only).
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
                self._rows = [("us-lease",)]
            elif "FROM RULES" in sql:
                self._rows = [
                    (
                        "us-lease.TX.001",
                        "Old TX deposit text.",
                        "Tex. Prop. Code § 92.103",
                        None,
                        None,
                        None,
                        [],
                        "confirmed",
                        None,
                        None,
                    ),
                    (
                        "us-lease.TX.002",
                        "Old TX rule about to be retired via text: null.",
                        "Tex. Prop. Code § 92.103",
                        None,
                        None,
                        None,
                        [],
                        "not_confirmed",
                        None,
                        None,
                    ),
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

    monkeypatch.setattr("engine.db.audit.connect", _fake_connect)
    diff = diff_rules_against_db(tx_rules_file, place="TX", database_url="postgresql://fake/db")
    assert [i.rule_id for i in diff.changed] == ["us-lease.TX.001"]
    assert [i.rule_id for i in diff.retired] == ["us-lease.TX.002"]
    assert diff.new == []

    # 3) import-dir dry-run reads packs/audited/<ST>/final-rules.yaml + beside statutes/*.md.
    pack_dir = _make_empty_pack(tmp_path)
    capsys.readouterr()
    rc_dry = run_cli(
        [
            "rules",
            "import-dir",
            str(FAKE_AUDITED_DIR),
            "--dry-run",
            "--pack-path",
            str(pack_dir),
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-01",
        ]
    )
    out = capsys.readouterr().out
    assert rc_dry == 0
    assert "CA: would import 1, refused 0" in out
    assert "TX: would import 2, refused 0" in out

    # 4) Real import-dir with per-place approvals defaults to approval_stage=provisional.
    approvals = tmp_path / "approvals.yaml"
    approvals.write_text(
        yaml.safe_dump(
            {
                "CA": {"approved_by": "owner", "approved_on": "2026-12-01"},
                "TX": {"approved_by": "owner", "approved_on": "2026-12-01"},
            }
        ),
        encoding="utf-8",
    )
    rc_real = run_cli(
        [
            "rules",
            "import-dir",
            str(FAKE_AUDITED_DIR),
            "--pack-path",
            str(pack_dir),
            "--approvals",
            str(approvals),
            "--no-audit",
        ]
    )
    assert rc_real == 0

    reloaded = load_pack(pack_dir)
    tx_by_id = {r.id: r for r in reloaded.rules_for("TX")}
    assert tx_by_id["us-lease.TX.001"].status == "confirmed"
    assert tx_by_id["us-lease.TX.001"].approval_stage == "provisional"
    assert tx_by_id["us-lease.TX.001"].review_by == date(2026, 10, 1)
    assert tx_by_id["us-lease.TX.002"].status == "retired"
    assert tx_by_id["us-lease.TX.002"].retired is True
    assert tx_by_id["us-lease.TX.002"].text is None
    assert tx_by_id["us-lease.TX.002"].approval_stage is None


def test_approval_stage_flows_through_confirmed_only_findings_export_and_finalize(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pack_dir = _make_empty_pack(tmp_path)
    tx_file = FAKE_AUDITED_DIR / "TX" / "final-rules.yaml"

    # Import with default approval_stage (provisional).
    imp = import_rules_for_place(
        tx_file,
        place="TX",
        approved_by="owner",
        approved_on="2026-12-01",
        pack_path=pack_dir,
        no_audit=True,
    )
    assert imp.approval_stage == "provisional"
    assert imp.added == ["us-lease.TX.001"]
    assert imp.retired == ["us-lease.TX.002"]

    # Export validates against JSON Schema and carries approval_stage="provisional".
    out_dir = tmp_path / "exports_prov"
    assert (
        run_cli(
            [
                "rules",
                "export",
                "--place",
                "TX",
                "--pack-path",
                str(pack_dir),
                "--out-dir",
                str(out_dir),
            ]
        )
        == 0
    )
    tx_json = json.loads((out_dir / "TX.json").read_text(encoding="utf-8"))
    validate_against_schema(tx_json, PLACE_RULES_SCHEMA_PATH)
    by_id_json = {r["id"]: r for r in tx_json["rules"]}
    assert by_id_json["us-lease.TX.001"]["approval_stage"] == "provisional"
    assert by_id_json["us-lease.TX.002"]["status"] == "retired"
    assert by_id_json["us-lease.TX.002"]["full"] is None

    # CONFIRMED_ONLY=true includes provisional rules AND carries approval_stage on findings.
    monkeypatch.setenv("CONFIRMED_ONLY", "true")
    lease_quote = "Landlord will return the security deposit within 90 days after move-out."
    lease_text = (
        "RESIDENTIAL LEASE AGREEMENT\n"
        "Property: 100 Congress Ave, Austin, TX 78701.\n"
        "Monthly Rent: $1,900.\n"
        f"Deposit: {lease_quote}\n"
        "Term: 12 months.\n"
    )

    def fake_llm(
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
                        "label": "Deposit Refund",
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
                        "title": "Deposit refund period exceeds 30 days",
                        "explanation": "Texas law requires deposit return within 30 days.",
                        "citation": "Tex. Prop. Code § 92.103",
                        "severity_signal": 0.9,
                        "conflicts_with_rule": True,
                        "is_omission_only": False,
                    },
                    {
                        "rule_id": "us-lease.TX.002",
                        "title": "Retired rule attempt",
                        "explanation": "Should be blocked.",
                        "citation": "Tex. Prop. Code § 92.103",
                        "severity_signal": 0.9,
                        "conflicts_with_rule": True,
                        "is_omission_only": False,
                    },
                ]
            }
        if "supported" in props:
            return {
                "supported": True,
                "conflicts_with_rule": True,
                "is_omission_only": False,
                "reason": "Direct conflict.",
            }
        return {
            "summary": "Deposit timing issue flagged.",
            "missing_protections": {"renter": [], "landlord": []},
            "questions": [],
            "parent_considerations": None,
        }

    resp_prov = TestClient(
        create_app(pack=load_pack(pack_dir), llm=FakeLLM(handler=fake_llm))
    ).post(
        "/v1/scans",
        files={"file": ("lease.txt", lease_text.encode("utf-8"), "text/plain")},
        data={"state": "TX"},
    )
    assert resp_prov.status_code == 200
    issues_prov = resp_prov.json()["potential_issues"]
    assert len(issues_prov) == 1
    assert issues_prov[0]["rule_id"] == "us-lease.TX.001"
    assert issues_prov[0]["approval_stage"] == "provisional"

    # Finalize moves TX from provisional -> final and writes to append-only audit table.
    recorded_audit: list[RuleImportAuditEntry] = []

    class _FakeCursor:
        def __enter__(self) -> _FakeCursor:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

        def execute(self, _query: str, _params: Any = None) -> None:
            return None

        def fetchone(self) -> tuple[Any, ...] | None:
            return ("us-lease",)

        def fetchall(self) -> list[tuple[Any, ...]]:
            return []

    class _FakeConn:
        def cursor(self) -> _FakeCursor:
            return _FakeCursor()

        def commit(self) -> None:
            return None

    @contextmanager
    def _fake_connect(_url: str | None = None, *, register_pgvector: bool = True) -> Any:
        yield _FakeConn()

    def _fake_append(
        entries: list[RuleImportAuditEntry], *, database_url: str | None = None
    ) -> int:
        recorded_audit.extend(entries)
        return len(entries)

    monkeypatch.setattr("engine.db.connection.connect", _fake_connect)
    monkeypatch.setattr("engine.db.audit.append_import_audit_rows", _fake_append)

    rc_fin = run_cli(
        [
            "rules",
            "finalize",
            "--place",
            "TX",
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-01",
            "--pack-path",
            str(pack_dir),
            "--database-url",
            "postgresql://fake/db",
        ]
    )
    assert rc_fin == 0
    assert len(recorded_audit) == 1
    assert recorded_audit[0].rule_id == "us-lease.TX.001"
    assert recorded_audit[0].action == "finalize"
    assert recorded_audit[0].approval_stage == "final"

    # Re-scan under CONFIRMED_ONLY=true now returns approval_stage="final".
    resp_final = TestClient(
        create_app(pack=load_pack(pack_dir), llm=FakeLLM(handler=fake_llm))
    ).post(
        "/v1/scans",
        files={"file": ("lease.txt", lease_text.encode("utf-8"), "text/plain")},
        data={"state": "TX"},
    )
    assert resp_final.status_code == 200
    assert resp_final.json()["potential_issues"][0]["approval_stage"] == "final"

    # Re-export carries approval_stage="final" and passes JSON Schema.
    out_final = tmp_path / "exports_final"
    assert (
        run_cli(
            [
                "rules",
                "export",
                "--place",
                "TX",
                "--pack-path",
                str(pack_dir),
                "--out-dir",
                str(out_final),
            ]
        )
        == 0
    )
    tx_final_json = json.loads((out_final / "TX.json").read_text(encoding="utf-8"))
    validate_against_schema(tx_final_json, PLACE_RULES_SCHEMA_PATH)
    assert tx_final_json["rules"][0]["approval_stage"] == "final"


def test_review_by_60_day_window_listed_in_tracker_and_coverage_json(tmp_path: Path) -> None:
    pack_dir = _make_empty_pack(tmp_path)
    ref_today = date(2026, 12, 1)

    (pack_dir / "rules" / "TX.yaml").write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "text": "Overdue rule.",
                    "status": "confirmed",
                    "approval_stage": "final",
                    "last_checked": "2026-11-01",
                    "review_by": (ref_today - timedelta(days=5)).isoformat(),
                    "review_reason": "Already passed effective date.",
                },
                {
                    "id": "us-lease.TX.002",
                    "text": "Due within 60 days boundary.",
                    "status": "confirmed",
                    "approval_stage": "provisional",
                    "last_checked": "2026-11-01",
                    "review_by": (ref_today + timedelta(days=60)).isoformat(),
                    "review_reason": "New statute takes effect in 60 days.",
                },
                {
                    "id": "us-lease.TX.003",
                    "text": "Far future review (61 days away).",
                    "status": "confirmed",
                    "approval_stage": "final",
                    "last_checked": "2026-11-01",
                    "review_by": (ref_today + timedelta(days=61)).isoformat(),
                    "review_reason": "Outside 60-day window.",
                },
                {
                    "id": "us-lease.TX.004",
                    "text": None,
                    "status": "retired",
                    "retired": True,
                    "review_by": (ref_today - timedelta(days=10)).isoformat(),
                    "review_reason": "Retired rules must not appear in review_due.",
                },
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )

    # 1) coverage.json lists only TX.001 (overdue) and TX.002 (<=60d), and passes JSON Schema.
    cov = get_coverage_from_pack(load_pack(pack_dir), today=ref_today)
    cov_payload = cov.to_export_payload()
    validate_against_schema(cov_payload, COVERAGE_SCHEMA_PATH)
    due_ids = [r["id"] for r in cov_payload["review_due"]]
    assert due_ids == ["us-lease.TX.001", "us-lease.TX.002"]
    assert cov_payload["review_due"][0]["overdue"] is True
    assert cov_payload["review_due"][1]["overdue"] is False

    # 2) tracker lists the exact same due rules in its rendered report.
    due_rows = build_review_due_rules(pack_dir, today=ref_today)
    assert [r.id for r in due_rows] == ["us-lease.TX.001", "us-lease.TX.002"]
    rendered = format_tracker_table(build_tracker_rows(pack_dir), review_due=due_rows)
    assert "us-lease.TX.001" in rendered
    assert "OVERDUE" in rendered
    assert "us-lease.TX.002" in rendered
    assert "DUE SOON" in rendered
    assert "us-lease.TX.003" not in rendered
    assert "us-lease.TX.004" not in rendered
