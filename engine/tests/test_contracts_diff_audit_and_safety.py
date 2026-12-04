"""Tests for export JSON Schemas, DB rules diff, append-only audit trail, and CONFIRMED_ONLY safety.

Zero real network calls: HTTP uses ``httpx.MockTransport`` and DB helpers use fake cursors
here (with real PostgreSQL trigger/diff tests in ``test_db_pgvector.py``).
"""

from __future__ import annotations

import hashlib
import json
import shutil
from contextlib import contextmanager
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml
from fastapi.testclient import TestClient

from engine.app.main import create_app
from engine.cli import run_cli
from engine.db.audit import (
    RuleImportAuditEntry,
    RuleImportAuditRecord,
    diff_rules_against_db,
    format_rule_diff,
    sha256_rule_text,
)
from engine.llm import FakeLLM, Message
from engine.packs import (
    COVERAGE_SCHEMA_PATH,
    PLACE_RULES_SCHEMA_PATH,
    ExportSchemaValidationError,
    export_coverage_json,
    export_rules_for_place,
    import_rules_for_place,
    load_pack,
    validate_against_schema,
    validate_coverage_json,
    validate_place_rules_json,
)
from scripts.law import PoliteHttpClient
from scripts.law.__main__ import run_law_cli
from scripts.law.http import write_statute_file

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_DIR = REPO_ROOT / "packs" / "sample"

STATUTE_103 = (
    "Sec. 92.103. OBLIGATION TO REFUND.\n"
    "(a) The landlord shall refund a security deposit to the tenant on or before "
    "the 30th day after the date the tenant surrenders the premises."
)
STATUTE_056 = (
    "Sec. 92.056. LANDLORD LIABILITY.\n"
    "(b) A landlord is liable to a tenant if the tenant has given written notice "
    "to repair or remedy a condition affecting health or safety."
)


def _make_fake_pack(tmp_path: Path) -> tuple[Path, str, str]:
    pack_dir = tmp_path / "pack"
    shutil.copytree(SAMPLE_DIR / "prompts", pack_dir / "prompts")
    (pack_dir / "rules").mkdir(parents=True)

    manifest = yaml.safe_load((SAMPLE_DIR / "pack.yaml").read_text(encoding="utf-8"))
    manifest["jurisdictions"] = {"TX": "Texas"}
    (pack_dir / "pack.yaml").write_text(
        yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8"
    )

    url_103 = "https://statutes.example.gov/tx/92.103"
    url_056 = "https://statutes.example.gov/tx/92.056"
    write_statute_file(
        pack_dir / "statutes" / "TX" / "prop-92.103.md",
        citation="Tex. Prop. Code § 92.103",
        source_url=url_103,
        text=STATUTE_103,
        collected_by="reviewer",
        date_fetched=date(2026, 12, 1),
    )
    write_statute_file(
        pack_dir / "statutes" / "TX" / "prop-92.056.md",
        citation="Tex. Prop. Code § 92.056",
        source_url=url_056,
        text=STATUTE_056,
        collected_by="reviewer",
        date_fetched=date(2026, 12, 1),
    )

    (pack_dir / "rules" / "TX.yaml").write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "plain": "Deposit must be returned within 30 days.",
                    "plain_es": "El depósito debe devolverse dentro de 30 días.",
                    "text": "The landlord must refund a security deposit within 30 days.",
                    "full_es": "El arrendador debe devolver el depósito en 30 días.",
                    "gaps": ["Forwarding address required under Sec. 92.107."],
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["TX/prop-92.103"],
                    "quotes": [
                        {
                            "file": "prop-92.103.md",
                            "quote": "The landlord shall refund a security deposit to the tenant",
                        }
                    ],
                    "source_url": url_103,
                    "last_checked": "2026-12-01",
                    "status": "confirmed",
                    "approved_by": "owner",
                },
                {
                    "id": "us-lease.TX.002",
                    "text": "Retired deposit rule.",
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["TX/prop-92.103"],
                    "status": "retired",
                    "retired": True,
                },
                {
                    "id": "us-lease.TX.003",
                    "text": "Unconfirmed repair rule.",
                    "citation": "Tex. Prop. Code § 92.056",
                    "clause_types": ["repairs"],
                    "statute_refs": ["TX/prop-92.056"],
                    "status": "not_confirmed",
                },
            ],
            sort_keys=False,
            allow_unicode=True,
        ),
        encoding="utf-8",
    )
    return pack_dir, url_103, url_056


def test_export_schema_contract_validates_fake_place_and_fails_loudly(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pack_dir, _, _ = _make_fake_pack(tmp_path)
    out_dir = tmp_path / "exports"

    # Export TX.json and coverage.json via CLI; both self-validate against docs/schemas/.
    rc = run_cli(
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
    assert rc == 0

    tx_data = json.loads((out_dir / "TX.json").read_text(encoding="utf-8"))
    cov_data = json.loads((out_dir / "coverage.json").read_text(encoding="utf-8"))

    # Explicitly validate exported artifacts against the committed JSON Schema files.
    validate_against_schema(tx_data, PLACE_RULES_SCHEMA_PATH)
    validate_against_schema(cov_data, COVERAGE_SCHEMA_PATH)

    # Contract violations fail loudly (missing field, extra field, bad status, bad date).
    bad_place = dict(tx_data)
    bad_place["unexpected_extra_key"] = True
    with pytest.raises(ExportSchemaValidationError, match="unexpected additional property"):
        validate_place_rules_json(bad_place)

    bad_rule_place = json.loads(json.dumps(tx_data))
    bad_rule_place["rules"][0]["status"] = "maybe"
    with pytest.raises(ExportSchemaValidationError, match="not in enum"):
        validate_place_rules_json(bad_rule_place)

    bad_cov = dict(cov_data)
    bad_cov.pop("places_with_confirmed_rules")
    with pytest.raises(ExportSchemaValidationError, match="missing required property"):
        validate_coverage_json(bad_cov)

    # Prove export fails loudly and refuses to write invalid output to disk.
    bad_out_dir = tmp_path / "bad_exports"
    monkeypatch.setattr(
        "engine.packs.exporter.build_exported_place",
        lambda **_kwargs: type(
            "_Broken",
            (),
            {"model_dump": lambda self, mode="json": {"code": "tx-bad"}},
        )(),
    )
    with pytest.raises(ExportSchemaValidationError):
        export_rules_for_place(place="TX", pack_path=pack_dir, out_dir=bad_out_dir)
    assert not (bad_out_dir / "TX.json").exists()

    # Same guarantee for coverage.json export.
    monkeypatch.setattr(
        "engine.db.coverage.get_coverage_from_pack",
        lambda _pack: type(
            "_BrokenCov",
            (),
            {"to_export_payload": lambda self: {"source": "invalid"}},
        )(),
    )
    with pytest.raises(ExportSchemaValidationError):
        export_coverage_json(out_dir=bad_out_dir, pack_path=pack_dir)
    assert not (bad_out_dir / "coverage.json").exists()


def test_rules_diff_against_db_prints_new_changed_side_by_side_retired_unchanged_no_writes(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    executed_sql: list[str] = []

    class _ReadOnlyCursor:
        def __init__(self) -> None:
            self._rows: list[tuple[Any, ...]] = []

        def __enter__(self) -> _ReadOnlyCursor:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

        def execute(self, query: str, _params: Any = None) -> None:
            norm = " ".join(query.split()).upper()
            executed_sql.append(norm)
            assert not any(
                norm.startswith(verb) for verb in ("INSERT", "UPDATE", "DELETE", "DROP", "ALTER")
            ), f"Diff must be strictly read-only, saw: {norm}"
            if "FROM PACK_METADATA" in norm:
                self._rows = [("us-lease",)]
            elif "FROM RULES" in norm:
                self._rows = [
                    (
                        "us-lease.TX.001",
                        "Old deposit wording: refund within 30 days.",
                        "Tex. Prop. Code § 92.103",
                        None,
                        None,
                        None,
                        [],
                        "confirmed",
                    ),
                    (
                        "us-lease.TX.002",
                        "Unchanged repair rule text.",
                        "Tex. Prop. Code § 92.056",
                        None,
                        None,
                        None,
                        [],
                        "confirmed",
                    ),
                    (
                        "us-lease.TX.003",
                        "Legacy rule that will be retired.",
                        "Tex. Prop. Code § 92.099",
                        None,
                        None,
                        None,
                        [],
                        "not_confirmed",
                    ),
                ]
            else:
                self._rows = []

        def fetchone(self) -> tuple[Any, ...] | None:
            return self._rows[0] if self._rows else None

        def fetchall(self) -> list[tuple[Any, ...]]:
            return list(self._rows)

    class _ReadOnlyConn:
        def cursor(self) -> _ReadOnlyCursor:
            return _ReadOnlyCursor()

    @contextmanager
    def _fake_connect(_url: str | None = None, *, register_pgvector: bool = True) -> Any:
        assert register_pgvector is False
        yield _ReadOnlyConn()

    monkeypatch.setattr("engine.db.audit.connect", _fake_connect)

    rewrite = tmp_path / "TX-final-rules.yaml"
    rewrite.write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "text": "Updated deposit wording: refund within 30 days of surrender.",
                    "citation": "Tex. Prop. Code § 92.103",
                },
                {
                    "id": "us-lease.TX.002",
                    "text": "Unchanged repair rule text.",
                    "citation": "Tex. Prop. Code § 92.056",
                },
                {
                    "id": "us-lease.TX.004",
                    "text": "Brand new statutory disclosure rule.",
                    "citation": "Tex. Prop. Code § 92.201",
                },
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )

    report = diff_rules_against_db(rewrite, place="TX", database_url="postgresql://fake/db")
    assert [i.rule_id for i in report.new] == ["us-lease.TX.004"]
    assert [i.rule_id for i in report.changed] == ["us-lease.TX.001"]
    assert [i.rule_id for i in report.retired] == ["us-lease.TX.003"]
    assert [i.rule_id for i in report.unchanged] == ["us-lease.TX.002"]

    rendered = format_rule_diff(report)
    assert "OLD (database)" in rendered and "NEW (import)" in rendered
    assert "Old deposit wording" in rendered
    assert "Updated deposit wording" in rendered

    # Exercise CLI entrypoint too.
    capsys.readouterr()
    rc = run_cli(
        ["rules", "diff", str(rewrite), "--place", "TX", "--database-url", "postgresql://fake/db"]
    )
    out = capsys.readouterr().out
    assert rc == 0
    assert "Summary: new=1, changed=1, retired=1, unchanged=1" in out
    assert "us-lease.TX.004" in out
    assert "us-lease.TX.003" in out
    assert executed_sql


def test_import_audit_trail_records_hashes_on_real_import_only_and_history_cli(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    pack_dir, _, _ = _make_fake_pack(tmp_path)
    recorded_entries: list[RuleImportAuditEntry] = []

    def _fake_append(
        entries: list[RuleImportAuditEntry], *, database_url: str | None = None
    ) -> int:
        assert database_url == "postgresql://fake/db"
        recorded_entries.extend(entries)
        return len(entries)

    def _fake_history(
        place: str, *, database_url: str | None = None, limit: int | None = None
    ) -> list[RuleImportAuditRecord]:
        assert place.upper() == "TX"
        assert database_url == "postgresql://fake/db"
        rows = [
            RuleImportAuditRecord(
                id=idx + 1,
                rule_id=e.rule_id,
                place=e.place,
                old_text_hash=e.old_text_hash,
                new_text_hash=e.new_text_hash,
                approved_by=e.approved_by,
                approved_on=e.approved_on,
                source_file_sha256=e.source_file_sha256,
                imported_at=e.imported_at or datetime(2026, 12, 1, 16, 0, tzinfo=UTC),
            )
            for idx, e in enumerate(recorded_entries)
        ]
        return rows[-limit:] if limit else rows

    monkeypatch.setattr("engine.db.audit.append_import_audit_rows", _fake_append)
    monkeypatch.setattr("engine.cli.get_import_history", _fake_history)

    rewrite = tmp_path / "TX-final-rules.yaml"
    rewrite.write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "text": "Revised 30-day deposit refund obligation.",
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["prop-92.103.md"],
                    "quotes": [
                        {
                            "file": "prop-92.103.md",
                            "quote": "The landlord shall refund a security deposit to the tenant",
                        }
                    ],
                },
                {
                    "id": "us-lease.TX.004",
                    "text": "New verified deposit receipt rule.",
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["prop-92.103.md"],
                    "quotes": [
                        {
                            "file": "prop-92.103.md",
                            "quote": "after the date the tenant surrenders the premises",
                        }
                    ],
                },
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    expected_file_sha = hashlib.sha256(rewrite.read_bytes()).hexdigest()

    # Dry run must NOT write audit rows.
    dry = import_rules_for_place(
        rewrite,
        place="TX",
        approved_by="owner",
        approved_on="2026-12-01",
        pack_path=pack_dir,
        dry_run=True,
        database_url="postgresql://fake/db",
    )
    assert dry.audit_rows_recorded == 0
    assert recorded_entries == []

    # Real import writes 1 row per affected rule: updated TX.001, added TX.004, retired TX.003.
    real = import_rules_for_place(
        rewrite,
        place="TX",
        approved_by="owner",
        approved_on="2026-12-01",
        pack_path=pack_dir,
        dry_run=False,
        database_url="postgresql://fake/db",
    )
    assert real.audit_rows_recorded == 3
    by_rid = {e.rule_id: e for e in recorded_entries}
    assert by_rid["us-lease.TX.001"].old_text_hash == sha256_rule_text(
        "The landlord must refund a security deposit within 30 days."
    )
    assert by_rid["us-lease.TX.001"].new_text_hash == sha256_rule_text(
        "Revised 30-day deposit refund obligation."
    )
    assert by_rid["us-lease.TX.004"].old_text_hash is None
    assert by_rid["us-lease.TX.004"].new_text_hash == sha256_rule_text(
        "New verified deposit receipt rule."
    )
    assert by_rid["us-lease.TX.003"].old_text_hash == sha256_rule_text("Unconfirmed repair rule.")
    assert by_rid["us-lease.TX.003"].new_text_hash is None
    assert all(e.source_file_sha256 == expected_file_sha for e in recorded_entries)
    assert all(e.approved_by == "owner" for e in recorded_entries)

    # CLI history prints the audit table cleanly.
    capsys.readouterr()
    rc = run_cli(["rules", "history", "--place", "TX", "--database-url", "postgresql://fake/db"])
    out = capsys.readouterr().out
    assert rc == 0
    assert "Import history for TX (3 rows):" in out
    assert "us-lease.TX.001" in out
    assert "us-lease.TX.004" in out
    assert "us-lease.TX.003" in out
    assert expected_file_sha[:12] in out


def test_confirmed_only_never_returns_not_confirmed_retired_or_midway_downgraded_rule(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Safety proof: under CONFIRMED_ONLY=true, neither not_confirmed, retired, nor a rule
    downgraded mid-way by a statute fingerprint change can ever appear in findings.
    """
    pack_dir, url_103, url_056 = _make_fake_pack(tmp_path)
    monkeypatch.setenv("CONFIRMED_ONLY", "true")

    deposit_quote = "Landlord will return the security deposit within 90 days after move-out."
    repair_quote = "Tenant waives all landlord liability for urgent health and safety repairs."
    lease_text = (
        "RESIDENTIAL LEASE AGREEMENT\n"
        "Property: 500 Congress Ave, Austin, TX 78701.\n"
        "Monthly Rent: $2,000 per month.\n"
        f"Deposit: {deposit_quote}\n"
        f"Repairs: {repair_quote}\n"
        "Term: 12 months beginning January 1, 2027.\n"
    )

    def adversarial_llm(
        _messages: list[Message], schema: dict[str, Any] | None
    ) -> dict[str, Any]:
        """Always tries to emit confirmed, retired, AND not_confirmed rule IDs."""
        props = (schema or {}).get("properties", {})
        if "is_target_contract" in props:
            return {
                "is_target_contract": True,
                "detected_contract_type": "residential lease",
                "detected_jurisdiction": "TX",
                "clause_types": ["deposit", "repairs"],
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
                        "original_quote": deposit_quote,
                    },
                    {
                        "clause_type": "repairs",
                        "label": "Repair Waiver",
                        "value": "Tenant waives all repair liability",
                        "original_quote": repair_quote,
                    },
                ]
            }
        if "findings" in props:
            return {
                "findings": [
                    {
                        "rule_id": "us-lease.TX.001",
                        "title": "Deposit refund period exceeds 30 days",
                        "explanation": "Texas law requires deposit refund within 30 days.",
                        "citation": "Tex. Prop. Code § 92.103",
                        "severity_signal": 0.9,
                        "conflicts_with_rule": True,
                        "is_omission_only": False,
                    },
                    {
                        "rule_id": "us-lease.TX.002",
                        "title": "Retired rule violation attempt",
                        "explanation": "Attempted citation of a retired rule.",
                        "citation": "Tex. Prop. Code § 92.103",
                        "severity_signal": 0.9,
                        "conflicts_with_rule": True,
                        "is_omission_only": False,
                    },
                    {
                        "rule_id": "us-lease.TX.003",
                        "title": "Unconfirmed repair rule violation attempt",
                        "explanation": "Attempted citation of an unconfirmed rule.",
                        "citation": "Tex. Prop. Code § 92.056",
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
            "summary": "Review complete.",
            "missing_protections": {"renter": [], "landlord": []},
            "questions": [],
            "parent_considerations": None,
        }

    # Phase 1: TX.001 is confirmed; TX.002 is retired; TX.003 is not_confirmed.
    pack_before = load_pack(pack_dir)
    app_before = create_app(pack=pack_before, llm=FakeLLM(handler=adversarial_llm))
    resp_before = TestClient(app_before).post(
        "/v1/scans",
        files={"file": ("lease.txt", lease_text.encode("utf-8"), "text/plain")},
        data={"state": "TX"},
    )
    assert resp_before.status_code == 200
    body_before = resp_before.json()
    returned_ids_before = [i["rule_id"] for i in body_before["potential_issues"]]
    assert returned_ids_before == ["us-lease.TX.001"]
    assert body_before["rule_ids"] == ["us-lease.TX.001"]
    assert "us-lease.TX.002" not in returned_ids_before
    assert "us-lease.TX.003" not in returned_ids_before

    # Phase 2: Mid-way official page fingerprint change downgrades TX.001 to not_confirmed.
    def changed_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if str(request.url) == url_103:
            return httpx.Response(
                200,
                text=(
                    "<html><body><p>Sec. 92.103. Amended statute: landlord shall refund "
                    "within 14 days.</p></body></html>"
                ),
            )
        if str(request.url) == url_056:
            return httpx.Response(200, text=f"<html><body><p>{STATUTE_056}</p></body></html>")
        return httpx.Response(404)

    with PoliteHttpClient(
        client=httpx.Client(transport=httpx.MockTransport(changed_handler)),
        delay_seconds=0.0,
        max_retries=0,
    ) as http:
        rc_daily = run_law_cli(
            [
                "daily",
                "--pack",
                str(pack_dir),
                "--report",
                str(tmp_path / "downgrade.md"),
                "--apply",
            ],
            http=http,
        )
    assert rc_daily == 1

    # Reload pack: TX.001 is now not_confirmed.
    pack_after = load_pack(pack_dir)
    statuses_after = {r.id: r.status for r in pack_after.rules_for("TX")}
    assert statuses_after["us-lease.TX.001"] == "not_confirmed"
    assert statuses_after["us-lease.TX.002"] == "retired"
    assert statuses_after["us-lease.TX.003"] == "not_confirmed"

    # Phase 3: Even with the adversarial LLM still proposing TX.001/002/003,
    # CONFIRMED_ONLY=true ensures ZERO findings leak into the API response.
    app_after = create_app(pack=pack_after, llm=FakeLLM(handler=adversarial_llm))
    resp_after = TestClient(app_after).post(
        "/v1/scans",
        files={"file": ("lease.txt", lease_text.encode("utf-8"), "text/plain")},
        data={"state": "TX"},
    )
    assert resp_after.status_code == 200
    body_after = resp_after.json()
    assert body_after["potential_issues"] == []
    assert body_after["rule_ids"] == []


# ---------------------------------------------------------------------------
# 5) Real import/import-dir/finalize require DB unless --no-audit; atomic rollback
# ---------------------------------------------------------------------------


def test_real_import_import_dir_and_finalize_refuse_without_db_unless_no_audit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Real import, import-dir, and finalize refuse without a DB unless --no-audit is passed."""
    from engine.packs.importer import RuleImportError, finalize_rules_for_place

    monkeypatch.delenv("DATABASE_URL", raising=False)
    pack_dir, _, _ = _make_fake_pack(tmp_path)
    tx_rules_file = pack_dir / "rules" / "TX.yaml"
    before_bytes = tx_rules_file.read_bytes()

    rewrite_dir = tmp_path / "rewrites"
    rewrite_dir.mkdir()
    rewrite = rewrite_dir / "TX-final-rules.yaml"
    rewrite.write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "text": "Revised 30-day deposit refund obligation.",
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

    # Dry-run import and import-dir still work with no database and no --no-audit.
    assert (
        run_cli(
            [
                "rules",
                "import",
                str(rewrite),
                "--place",
                "TX",
                "--approved-by",
                "owner",
                "--approved-on",
                "2026-12-03",
                "--pack-path",
                str(pack_dir),
                "--dry-run",
            ]
        )
        == 0
    )
    assert (
        run_cli(
            [
                "rules",
                "import-dir",
                str(rewrite_dir),
                "--pack-path",
                str(pack_dir),
                "--approved-by",
                "owner",
                "--approved-on",
                "2026-12-03",
                "--dry-run",
            ]
        )
        == 0
    )
    assert tx_rules_file.read_bytes() == before_bytes

    # Real import without DB and without --no-audit refuses and leaves TX.yaml untouched.
    capsys.readouterr()
    rc_imp = run_cli(
        [
            "rules",
            "import",
            str(rewrite),
            "--place",
            "TX",
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-03",
            "--pack-path",
            str(pack_dir),
        ]
    )
    assert rc_imp == 1
    assert "--no-audit" in capsys.readouterr().err
    assert tx_rules_file.read_bytes() == before_bytes

    # Real import-dir without DB and without --no-audit refuses and leaves TX.yaml untouched.
    capsys.readouterr()
    rc_dir = run_cli(
        [
            "rules",
            "import-dir",
            str(rewrite_dir),
            "--pack-path",
            str(pack_dir),
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-03",
        ]
    )
    assert rc_dir == 1
    assert "--no-audit" in capsys.readouterr().err
    assert tx_rules_file.read_bytes() == before_bytes

    # Explicit --no-audit succeeds for import-dir (writes provisional rules).
    rc_dir_ok = run_cli(
        [
            "rules",
            "import-dir",
            str(rewrite_dir),
            "--pack-path",
            str(pack_dir),
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-03",
            "--no-audit",
        ]
    )
    assert rc_dir_ok == 0
    after_import_bytes = tx_rules_file.read_bytes()
    assert after_import_bytes != before_bytes
    assert load_pack(pack_dir).rules_for("TX")[0].approval_stage == "provisional"

    # Real finalize without DB and without --no-audit refuses and leaves TX.yaml unchanged.
    with pytest.raises(RuleImportError, match="--no-audit"):
        finalize_rules_for_place(
            place="TX",
            approved_by="owner",
            approved_on="2026-12-03",
            pack_path=pack_dir,
        )
    assert tx_rules_file.read_bytes() == after_import_bytes

    capsys.readouterr()
    rc_fin = run_cli(
        [
            "rules",
            "finalize",
            "--place",
            "TX",
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-03",
            "--pack-path",
            str(pack_dir),
        ]
    )
    assert rc_fin == 1
    assert "--no-audit" in capsys.readouterr().err
    assert tx_rules_file.read_bytes() == after_import_bytes

    # Explicit --no-audit succeeds for finalize.
    rc_fin_ok = run_cli(
        [
            "rules",
            "finalize",
            "--place",
            "TX",
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-03",
            "--pack-path",
            str(pack_dir),
            "--no-audit",
        ]
    )
    assert rc_fin_ok == 0
    assert load_pack(pack_dir).rules_for("TX")[0].approval_stage == "final"


def test_import_and_finalize_are_atomic_when_audit_insert_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """If audit insert fails, rules files stay byte-for-byte unchanged and DB rolls back."""
    from contextlib import contextmanager

    from engine.packs.importer import RuleImportError, finalize_rules_for_place

    pack_dir, _, _ = _make_fake_pack(tmp_path)
    tx_rules_file = pack_dir / "rules" / "TX.yaml"
    original_bytes = tx_rules_file.read_bytes()

    rewrite = tmp_path / "TX-final-rules.yaml"
    rewrite.write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "text": "Revised 30-day deposit refund obligation.",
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

    def _boom_append(
        entries: list[RuleImportAuditEntry], *, database_url: str | None = None
    ) -> int:
        raise RuntimeError("simulated audit table outage")

    monkeypatch.setattr("engine.db.audit.append_import_audit_rows", _boom_append)

    # 1) rules import against existing TX.yaml -> fails and restores original_bytes exactly.
    with pytest.raises(RuleImportError, match="left unchanged"):
        import_rules_for_place(
            rewrite,
            place="TX",
            approved_by="owner",
            approved_on="2026-12-03",
            pack_path=pack_dir,
            database_url="postgresql://fake/db",
        )
    assert tx_rules_file.read_bytes() == original_bytes

    # 2) rules import-dir via CLI when audit insert fails -> exits 1 and leaves TX.yaml unchanged.
    rewrite_dir = tmp_path / "batch_atomic"
    rewrite_dir.mkdir()
    (rewrite_dir / "TX-final-rules.yaml").write_bytes(rewrite.read_bytes())
    rc_batch = run_cli(
        [
            "rules",
            "import-dir",
            str(rewrite_dir),
            "--pack-path",
            str(pack_dir),
            "--approved-by",
            "owner",
            "--approved-on",
            "2026-12-03",
            "--database-url",
            "postgresql://fake/db",
        ]
    )
    assert rc_batch == 1
    assert tx_rules_file.read_bytes() == original_bytes

    # 3) rules finalize when audit insert fails -> restores TX.yaml and never commits DB UPDATE.
    import_rules_for_place(
        rewrite,
        place="TX",
        approved_by="owner",
        approved_on="2026-12-03",
        pack_path=pack_dir,
        no_audit=True,
    )
    provisional_bytes = tx_rules_file.read_bytes()

    committed = {"count": 0}

    class _FakeCursor:
        def __init__(self) -> None:
            self._last_sql = ""

        def __enter__(self) -> _FakeCursor:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

        def execute(self, sql: str, _params: Any = None) -> None:
            self._last_sql = sql

        def fetchone(self) -> tuple[str] | None:
            if "pack_metadata" in self._last_sql:
                return ("us-lease",)
            return None

        def fetchall(self) -> list[tuple[str, str]]:
            if "FROM rules" in self._last_sql:
                return [("us-lease.TX.001", "Revised 30-day deposit refund obligation.")]
            return []

    class _FakeConn:
        def cursor(self) -> _FakeCursor:
            return _FakeCursor()

        def commit(self) -> None:
            committed["count"] += 1

    @contextmanager
    def _fake_connect(_url: str | None = None, *, register_pgvector: bool = True) -> Any:
        yield _FakeConn()

    monkeypatch.setattr("engine.db.connection.connect", _fake_connect)

    with pytest.raises(RuleImportError, match="left unchanged"):
        finalize_rules_for_place(
            place="TX",
            approved_by="owner",
            approved_on="2026-12-03",
            pack_path=pack_dir,
            database_url="postgresql://fake/db",
        )
    assert tx_rules_file.read_bytes() == provisional_bytes
    assert committed["count"] == 0
    assert load_pack(pack_dir).rules_for("TX")[0].approval_stage == "provisional"
