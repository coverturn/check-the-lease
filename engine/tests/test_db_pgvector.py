"""Database integration tests for migrations, load-pack, and PgVectorRuleRetriever.

Skipped unless DATABASE_URL is set. Runs in CI against a pgvector service
container and locally against docker-compose.yml.
"""

from __future__ import annotations

import os
from datetime import date
from pathlib import Path

import pytest

from engine.db import connect, load_pack_into_db, run_migrations
from engine.packs import (
    Pack,
    PackConfig,
    Program,
    Rule,
    ScoringThresholds,
    StatuteDocument,
)
from engine.pipeline import Clause
from engine.retrieval import FakeEmbedder, PgVectorRuleRetriever

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()

pytestmark = [
    pytest.mark.db,
    pytest.mark.skipif(
        not DATABASE_URL,
        reason="DATABASE_URL is not set; skipping PostgreSQL+pgvector tests",
    ),
]


def _make_test_pack() -> Pack:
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
        id="test-db-pack",
        name="Test DB Pack",
        version="test-v1",
        contract_type="residential lease",
        jurisdictions={"Z1": "Testland", "Z2": "Otherland"},
        clause_types=["deposit", "entry", "repairs"],
        required_disclaimers={"en": "Legal information only."},
        output_languages=["en"],
        scoring=scoring,
    )
    rules = {
        "Z1": [
            Rule(
                id="test-db.Z1.001",
                text=(
                    "Security deposit must be returned within 21 days of move-out with "
                    "an itemised statement."
                ),
                citation="Cal. Civ. Code § 1950.5",
                clause_types=["deposit"],
                statute_refs=["Z1/civ-1950.5"],
            ),
            Rule(
                id="test-db.Z1.002",
                text="Landlord must give 24 hours written notice before non-emergency entry.",
                citation="Cal. Civ. Code § 1954",
                clause_types=["entry"],
                statute_refs=[],
            ),
            Rule(
                id="test-db.Z1.003",
                text="General habitability and major repair obligations apply.",
                citation="Cal. Civ. Code § 1942",
                clause_types=[],
                statute_refs=[],
            ),
        ],
        "Z2": [
            Rule(
                id="test-db.Z2.001",
                text="Security deposit must be returned within 30 days in Otherland.",
                citation="Tex. Prop. Code § 92.103",
                clause_types=["deposit"],
                statute_refs=[],
            ),
        ],
    }
    statutes = {
        "Z1/civ-1950.5": StatuteDocument(
            statute_ref="Z1/civ-1950.5",
            jurisdiction_code="Z1",
            citation="Cal. Civ. Code § 1950.5",
            source_url="https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=1950.5.",
            date_fetched=date(2026, 11, 30),
            text=(
                "(a) Security means any payment, fee, deposit, or charge imposed at the beginning "
                "of the tenancy.\n\n"
                "(g) No later than 21 calendar days after the tenant has vacated the premises, "
                "the landlord shall furnish an itemized statement and return any remaining deposit."
            ),
        )
    }
    programs = {
        "Z1": [Program(name="Testland Legal Aid", org="Z1 Aid", category="legal-aid")]
    }
    return Pack(config=config, rules=rules, programs=programs, statutes=statutes)


def _cleanup_test_pack(database_url: str) -> None:
    with connect(database_url) as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM statute_chunks WHERE pack_id = %s", ("test-db-pack",))
            cur.execute("DELETE FROM retired_rules WHERE pack_id = %s", ("test-db-pack",))
            cur.execute("DELETE FROM rules WHERE pack_id = %s", ("test-db-pack",))
            cur.execute("DELETE FROM programs WHERE pack_id = %s", ("test-db-pack",))
            cur.execute("DELETE FROM jurisdictions WHERE pack_id = %s", ("test-db-pack",))
            cur.execute("DELETE FROM pack_metadata WHERE pack_id = %s", ("test-db-pack",))
        conn.commit()


def test_migrations_and_privacy_schema_constraints() -> None:
    run_migrations(DATABASE_URL)
    # Re-running migrations is idempotent.
    assert run_migrations(DATABASE_URL) == []

    forbidden_cols = {"text", "document_text", "lease_text", "content", "raw_text", "body"}
    with connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            for table in ("scans", "scan_steps"):
                cur.execute(
                    """
                    SELECT column_name
                    FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = %s
                    """,
                    (table,),
                )
                cols = {row[0] for row in cur.fetchall()}
                assert cols, f"Expected table {table} to exist"
                assert cols.isdisjoint(forbidden_cols), (
                    f"Table {table} must not have document text columns: {cols & forbidden_cols}"
                )


def test_load_pack_is_idempotent_and_pgvector_retrieves_rules_and_passages(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CONFIRMED_ONLY", "false")
    run_migrations(DATABASE_URL)
    pack = _make_test_pack()
    embedder = FakeEmbedder()

    try:
        first = load_pack_into_db(pack, embedder, database_url=DATABASE_URL)
        second = load_pack_into_db(pack, embedder, database_url=DATABASE_URL)
        assert first == second
        assert first.jurisdictions == 2
        assert first.rules == 4
        assert first.statute_chunks == 2

        with connect(DATABASE_URL) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT COUNT(*) FROM rules WHERE pack_id = %s", ("test-db-pack",))
                assert cur.fetchone()[0] == 4
                cur.execute(
                    "SELECT COUNT(*) FROM statute_chunks WHERE pack_id = %s", ("test-db-pack",)
                )
                assert cur.fetchone()[0] == 2
                cur.execute(
                    "SELECT pack_version FROM pack_metadata WHERE pack_id = %s", ("test-db-pack",)
                )
                assert cur.fetchone()[0] == "test-v1"

        retriever = PgVectorRuleRetriever(pack, database_url=DATABASE_URL, embedder=embedder)

        deposit_clause = Clause(
            clause_type="deposit",
            label="Security Deposit",
            value="Returned in 90 days",
            original_quote=(
                "Landlord shall return any security deposit balance within 90 days of move-out."
            ),
        )
        retrieved = retriever.retrieve(deposit_clause, "Z1")
        retrieved_ids = [r.rule.id for r in retrieved]
        assert retrieved_ids[0] == "test-db.Z1.001"
        # Entry-typed rule must be filtered out; Z2 rule must be filtered out.
        assert "test-db.Z1.002" not in retrieved_ids
        assert "test-db.Z2.001" not in retrieved_ids
        # Statute passages for Z1/civ-1950.5 must be attached to the deposit rule.
        assert len(retrieved[0].statute_passages) >= 1
        assert retrieved[0].statute_passages[0].citation == "Cal. Civ. Code § 1950.5"
        assert retrieved[0].statute_passages[0].subsection == "(g)"

        # Free-text query retrieval for /v1/ask.
        q_rules, q_passages = retriever.retrieve_for_query(
            "How many days does a landlord have to return a security deposit?", "Z1"
        )
        assert q_rules[0].rule.id == "test-db.Z1.001"
        assert len(q_passages) >= 1
    finally:
        _cleanup_test_pack(DATABASE_URL)


def test_sample_pack_loads_twice_without_duplicates_in_db() -> None:
    from engine.packs import load_pack

    run_migrations(DATABASE_URL)
    raw_sample = load_pack(Path(__file__).resolve().parents[2] / "packs" / "sample")
    # Use a test pack_id and rule-id prefix so DB tests never overwrite real embeddings.
    test_pack_id = "test-sample-idempotency"
    isolated = raw_sample.model_copy(deep=True)
    isolated.config.id = test_pack_id
    isolated.config.jurisdictions = {"Z3": "Sample Testland"}
    isolated.rules = {
        "Z3": [
            r.model_copy(
                update={
                    "id": f"{test_pack_id}.{r.id}",
                    "statute_refs": [
                        f"Z3/{ref.split('/', 1)[1]}" if "/" in ref else ref
                        for ref in r.statute_refs
                    ],
                }
            )
            for r in raw_sample.rules["CA"]
        ]
    }
    isolated.statutes = {
        (new_ref := (f"Z3/{key.split('/', 1)[1]}" if "/" in key else key)): doc.model_copy(
            update={"statute_ref": new_ref, "jurisdiction_code": "Z3"}
        )
        for key, doc in raw_sample.statutes.items()
        if doc.jurisdiction_code == "CA"
    }
    isolated.programs = {"Z3": list(raw_sample.programs.get("CA", []))}
    embedder = FakeEmbedder()

    try:
        first = load_pack_into_db(isolated, embedder, database_url=DATABASE_URL)
        second = load_pack_into_db(isolated, embedder, database_url=DATABASE_URL)
        expected_active = len(raw_sample.active_rules_for("CA"))
        assert expected_active == 10
        assert first.rules == second.rules == expected_active
        assert first.jurisdictions == second.jurisdictions == 1
        assert first.statute_chunks == second.statute_chunks > 0

        with connect(DATABASE_URL) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT COUNT(*) FROM rules WHERE pack_id = %s", (test_pack_id,))
                assert cur.fetchone()[0] == expected_active
    finally:
        with connect(DATABASE_URL) as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM statute_chunks WHERE pack_id = %s", (test_pack_id,))
                cur.execute("DELETE FROM retired_rules WHERE pack_id = %s", (test_pack_id,))
                cur.execute("DELETE FROM rules WHERE pack_id = %s", (test_pack_id,))
                cur.execute("DELETE FROM programs WHERE pack_id = %s", (test_pack_id,))
                cur.execute("DELETE FROM jurisdictions WHERE pack_id = %s", (test_pack_id,))
                cur.execute("DELETE FROM pack_metadata WHERE pack_id = %s", (test_pack_id,))
            conn.commit()


def test_db_coverage_and_spanish_gaps_hydration_from_postgres() -> None:
    from fastapi.testclient import TestClient

    from engine.app.main import create_app
    from engine.db.coverage import get_coverage_from_db

    run_migrations(DATABASE_URL)
    base = _make_test_pack()
    pack_id = "test-db-coverage-pack"
    base.config.id = pack_id
    base.config.jurisdictions = {"Z4": "Confirmed State", "Z5": "Draft State"}
    base.statutes = {}
    base.programs = {}
    base.rules = {
        "Z4": [
            Rule(
                id="cov.Z4.001",
                plain="Deposit returned in 30 days.",
                plain_es="El depósito se devuelve en 30 días.",
                text="Landlord must return security deposit within 30 days.",
                full_es="El arrendador debe devolver el depósito en 30 días.",
                gaps=["Local ordinances may be stricter."],
                citation="Z4 Code § 1",
                clause_types=["deposit"],
                status="confirmed",
                last_checked=date(2026, 12, 1),
            ),
            Rule(
                id="cov.Z4.002",
                text="Unconfirmed draft rule.",
                citation="Z4 Code § 2",
                clause_types=["deposit"],
                status="not_confirmed",
            ),
            Rule(
                id="cov.Z4.003",
                text="Retired old rule.",
                citation="Z4 Code § 3",
                clause_types=["deposit"],
                status="retired",
                retired=True,
            ),
        ],
        "Z5": [
            Rule(
                id="cov.Z5.001",
                text="Draft-only place rule.",
                citation="Z5 Code § 1",
                clause_types=["entry"],
                status="not_confirmed",
            ),
        ],
    }
    embedder = FakeEmbedder()
    try:
        load_pack_into_db(base, embedder, database_url=DATABASE_URL)
        cov = get_coverage_from_db(DATABASE_URL, pack_id=pack_id, today=date(2026, 12, 1))
        assert cov.source == "database"
        assert cov.places_with_confirmed_rules == 1
        assert cov.confirmed == 1
        assert cov.not_confirmed == 2
        assert cov.retired == 1

        by_code = {p.code: p for p in cov.places}
        assert by_code["Z4"].confirmed == 1
        assert by_code["Z4"].not_confirmed == 1
        assert by_code["Z4"].retired == 1
        assert by_code["Z4"].last_checked == "2026-12-01"
        assert by_code["Z5"].confirmed == 0
        assert by_code["Z5"].last_checked is None

        app = create_app(pack=base, database_url=DATABASE_URL)
        resp = TestClient(app).get("/v1/coverage")
        assert resp.status_code == 200
        body = resp.json()
        assert body["source"] == "database"
        assert body["places_with_confirmed_rules"] == 1
        assert body["totals"]["confirmed"] == 1
        assert body["totals"]["not_confirmed"] == 2
        assert body["totals"]["retired"] == 1

        # Verify pgvector retriever hydrates plain_es, full_es, gaps from PostgreSQL.
        empty_pack = base.model_copy(update={"rules": {"Z4": [], "Z5": []}})
        retriever = PgVectorRuleRetriever(empty_pack, database_url=DATABASE_URL, embedder=embedder)
        hits = retriever.retrieve(
            Clause(
                clause_type="deposit",
                label="Deposit",
                value="90 days",
                original_quote="Deposit returned in 90 days.",
            ),
            "Z4",
        )
        by_id = {h.rule.id: h.rule for h in hits}
        assert by_id["cov.Z4.001"].plain_es == "El depósito se devuelve en 30 días."
        assert by_id["cov.Z4.001"].full_es == "El arrendador debe devolver el depósito en 30 días."
        assert by_id["cov.Z4.001"].gaps == ["Local ordinances may be stricter."]
    finally:
        with connect(DATABASE_URL) as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM statute_chunks WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM retired_rules WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM rules WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM programs WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM jurisdictions WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM pack_metadata WHERE pack_id = %s", (pack_id,))
            conn.commit()


def test_db_rules_diff_and_append_only_import_audit_trigger(tmp_path: Path) -> None:
    import hashlib
    import shutil
    import uuid

    import psycopg
    import yaml

    from engine.db.audit import (
        diff_rules_against_db,
        format_import_history,
        format_rule_diff,
        get_import_history,
    )
    from engine.packs import import_rules_for_place
    from scripts.law.http import write_statute_file

    run_migrations(DATABASE_URL)

    # Unique place code per test run because rule_import_audit is strictly append-only.
    place = f"Z{uuid.uuid4().hex[:3].upper()}"
    pack_id = f"test-audit-{place.lower()}"

    base = _make_test_pack()
    base.config.id = pack_id
    base.config.jurisdictions = {place: f"Audit State {place}"}
    base.statutes = {}
    base.programs = {}
    base.rules = {
        place: [
            Rule(
                id=f"aud.{place}.001",
                text="Old deposit refund wording.",
                citation=f"{place} Code § 1",
                clause_types=["deposit"],
                status="confirmed",
                last_checked=date(2026, 12, 1),
            ),
            Rule(
                id=f"aud.{place}.002",
                text="Unchanged habitability rule.",
                citation=f"{place} Code § 2",
                clause_types=["repairs"],
                status="confirmed",
                last_checked=date(2026, 12, 1),
            ),
            Rule(
                id=f"aud.{place}.003",
                text="Old rule to be retired.",
                citation=f"{place} Code § 3",
                clause_types=["entry"],
                status="not_confirmed",
            ),
        ]
    }
    embedder = FakeEmbedder()

    # Build a small pack directory for real import audit testing.
    pack_dir = tmp_path / "pack"
    sample_dir = Path(__file__).resolve().parents[2] / "packs" / "sample"
    shutil.copytree(sample_dir / "prompts", pack_dir / "prompts")
    (pack_dir / "rules").mkdir(parents=True)
    manifest = yaml.safe_load((sample_dir / "pack.yaml").read_text(encoding="utf-8"))
    manifest["id"] = pack_id
    manifest["jurisdictions"] = {place: f"Audit State {place}"}
    (pack_dir / "pack.yaml").write_text(
        yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8"
    )
    statute_body = "Sec. 1. Landlord shall refund deposits within 30 days and keep premises safe."
    write_statute_file(
        pack_dir / "statutes" / place / "sec-1.md",
        citation=f"{place} Code § 1",
        source_url="https://statutes.example.gov/sec-1",
        text=statute_body,
        collected_by="reviewer",
        date_fetched=date(2026, 12, 1),
    )
    (pack_dir / "rules" / f"{place}.yaml").write_text(
        yaml.safe_dump(
            [
                {
                    "id": r.id,
                    "text": r.text,
                    "citation": r.citation,
                    "clause_types": r.clause_types,
                    "statute_refs": [f"{place}/sec-1"],
                }
                for r in base.rules[place]
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )

    rewrite = tmp_path / f"{place}-final-rules.yaml"
    rewrite.write_text(
        yaml.safe_dump(
            [
                {
                    "id": f"aud.{place}.001",
                    "text": "New deposit refund wording: 30 days.",
                    "citation": f"{place} Code § 1",
                    "clause_types": ["deposit"],
                    "statute_refs": ["sec-1.md"],
                    "quotes": [{"file": "sec-1.md", "quote": "Landlord shall refund deposits"}],
                },
                {
                    "id": f"aud.{place}.002",
                    "text": "Unchanged habitability rule.",
                    "citation": f"{place} Code § 2",
                    "clause_types": ["repairs"],
                    "statute_refs": ["sec-1.md"],
                    "quotes": [{"file": "sec-1.md", "quote": "keep premises safe"}],
                },
                {
                    "id": f"aud.{place}.004",
                    "text": "Newly added statutory protection.",
                    "citation": f"{place} Code § 4",
                    "clause_types": ["deposit"],
                    "statute_refs": ["sec-1.md"],
                    "quotes": [{"file": "sec-1.md", "quote": "within 30 days"}],
                },
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    expected_sha = hashlib.sha256(rewrite.read_bytes()).hexdigest()

    try:
        load_pack_into_db(base, embedder, database_url=DATABASE_URL)

        # 1) Read-only diff against real Postgres.
        diff = diff_rules_against_db(
            rewrite, place=place, database_url=DATABASE_URL, pack_id=pack_id
        )
        assert [i.rule_id for i in diff.new] == [f"aud.{place}.004"]
        assert [i.rule_id for i in diff.changed] == [f"aud.{place}.001"]
        assert [i.rule_id for i in diff.retired] == [f"aud.{place}.003"]
        assert [i.rule_id for i in diff.unchanged] == [f"aud.{place}.002"]
        rendered = format_rule_diff(diff)
        assert "OLD (database)" in rendered and "NEW (import)" in rendered

        # 2) Real import writes append-only audit rows in PostgreSQL.
        summary = import_rules_for_place(
            rewrite,
            place=place,
            approved_by="owner",
            approved_on="2026-12-01",
            pack_path=pack_dir,
            database_url=DATABASE_URL,
        )
        assert summary.audit_rows_recorded == 4

        history = get_import_history(place, database_url=DATABASE_URL)
        assert len(history) == 4
        assert all(rec.source_file_sha256 == expected_sha for rec in history)
        assert all(rec.approved_by == "owner" for rec in history)
        table_text = format_import_history(place, history)
        assert f"aud.{place}.001" in table_text
        assert expected_sha[:12] in table_text

        # 3) PostgreSQL trigger enforces append-only: UPDATE and DELETE MUST fail.
        target_id = history[0].id
        with connect(DATABASE_URL, register_pgvector=False) as conn:
            with pytest.raises(psycopg.errors.RaiseException, match="append-only"):
                with conn.cursor() as cur:
                    cur.execute(
                        "UPDATE rule_import_audit SET approved_by = 'tampered' WHERE id = %s",
                        (target_id,),
                    )
            conn.rollback()
            with pytest.raises(psycopg.errors.RaiseException, match="append-only"):
                with conn.cursor() as cur:
                    cur.execute("DELETE FROM rule_import_audit WHERE id = %s", (target_id,))
            conn.rollback()
    finally:
        with connect(DATABASE_URL) as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM statute_chunks WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM retired_rules WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM rules WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM programs WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM jurisdictions WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM pack_metadata WHERE pack_id = %s", (pack_id,))
            conn.commit()


def test_db_finalize_provisional_to_final_and_audited_preview_script(tmp_path: Path) -> None:
    import json
    import os
    import shutil
    import subprocess
    import uuid

    import yaml

    from engine.db.audit import get_import_history
    from engine.db.coverage import get_coverage_from_db
    from engine.packs import (
        COVERAGE_SCHEMA_PATH,
        PLACE_RULES_SCHEMA_PATH,
        finalize_rules_for_place,
        validate_against_schema,
    )

    run_migrations(DATABASE_URL)

    # Part A: Real PostgreSQL finalize (provisional -> final) + append-only audit + review_due.
    place = f"F{uuid.uuid4().hex[:3].upper()}"
    pack_id = f"test-finalize-{place.lower()}"
    base = _make_test_pack()
    base.config.id = pack_id
    base.config.jurisdictions = {place: f"Finalize State {place}"}
    base.statutes = {}
    base.programs = {}
    base.rules = {
        place: [
            Rule(
                id=f"fin.{place}.001",
                text="Provisional rule awaiting final approval.",
                citation=f"{place} Code § 1",
                clause_types=["deposit"],
                status="confirmed",
                approval_stage="provisional",
                last_checked=date(2026, 12, 1),
                review_by=date(2026, 12, 20),
                review_reason="Upcoming statutory amendment.",
            )
        ]
    }
    embedder = FakeEmbedder()
    try:
        load_pack_into_db(base, embedder, database_url=DATABASE_URL)
        cov = get_coverage_from_db(DATABASE_URL, pack_id=pack_id, today=date(2026, 12, 1))
        assert [r.id for r in cov.review_due] == [f"fin.{place}.001"]

        fin = finalize_rules_for_place(
            place=place,
            approved_by="owner",
            approved_on="2026-12-01",
            database_url=DATABASE_URL,
            pack_id=pack_id,
        )
        assert fin.finalized_rule_ids == [f"fin.{place}.001"]
        assert fin.db_updated is True
        assert fin.audit_rows_recorded == 1

        with connect(DATABASE_URL, register_pgvector=False) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT approval_stage FROM rules WHERE id = %s", (f"fin.{place}.001",))
                assert cur.fetchone()[0] == "final"

        hist = get_import_history(place, database_url=DATABASE_URL)
        assert len(hist) == 1
        assert hist[0].action == "finalize"
        assert hist[0].approval_stage == "final"
    finally:
        with connect(DATABASE_URL) as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM statute_chunks WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM retired_rules WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM rules WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM programs WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM jurisdictions WHERE pack_id = %s", (pack_id,))
                cur.execute("DELETE FROM pack_metadata WHERE pack_id = %s", (pack_id,))
            conn.commit()

    # Part B: Execute scripts/audited_preview.sh end-to-end on the fake audited fixture.
    repo_root = Path(__file__).resolve().parents[2]
    script_path = repo_root / "scripts" / "audited_preview.sh"
    fake_audited = Path(__file__).resolve().parent / "fixtures" / "fake_audited"
    out_dir = tmp_path / "preview_out"

    env = dict(os.environ)
    env["BASE_DATABASE_URL"] = DATABASE_URL
    proc = subprocess.run(
        [str(script_path), str(out_dir), "owner", "2026-12-01", str(fake_audited)],
        cwd=str(repo_root),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"stdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
    assert "Audited Preview Coverage Totals" in proc.stdout

    cov_data = json.loads((out_dir / "coverage.json").read_text(encoding="utf-8"))
    validate_against_schema(cov_data, COVERAGE_SCHEMA_PATH)
    assert cov_data["source"] == "database"
    assert cov_data["places_with_confirmed_rules"] == 2
    assert cov_data["confirmed"] == 2
    assert cov_data["retired"] == 1
    assert [r["id"] for r in cov_data["review_due"]] == ["us-lease.TX.001"]

    tx_data = json.loads((out_dir / "TX.json").read_text(encoding="utf-8"))
    ca_data = json.loads((out_dir / "CA.json").read_text(encoding="utf-8"))
    validate_against_schema(tx_data, PLACE_RULES_SCHEMA_PATH)
    validate_against_schema(ca_data, PLACE_RULES_SCHEMA_PATH)
    assert tx_data["rules"][0]["approval_stage"] == "provisional"
    assert tx_data["rules"][1]["status"] == "retired"
    assert tx_data["rules"][1]["full"] is None

    # Part C: audited_preview.sh MUST fail loudly on any refused rule (bad quote).
    bad_audited = tmp_path / "bad_audited"
    shutil.copytree(fake_audited, bad_audited)
    bad_tx_file = bad_audited / "TX" / "final-rules.yaml"
    bad_rows = yaml.safe_load(bad_tx_file.read_text(encoding="utf-8"))
    bad_rows[0]["quotes"][0]["quote"] = "totally invented quote not in statute"
    bad_tx_file.write_text(yaml.safe_dump(bad_rows, sort_keys=False), encoding="utf-8")

    bad_out = tmp_path / "bad_preview_out"
    bad_proc = subprocess.run(
        [str(script_path), str(bad_out), "owner", "2026-12-01", str(bad_audited)],
        cwd=str(repo_root),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert bad_proc.returncode != 0
    assert "refused 1" in bad_proc.stdout
    assert not (bad_out / "coverage.json").exists()
