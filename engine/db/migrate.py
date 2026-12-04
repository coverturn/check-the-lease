"""Plain SQL migration runner for engine/db/migrations/*.sql."""

from __future__ import annotations

from pathlib import Path

from engine.db.connection import connect

MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"


def list_migration_files(migrations_dir: Path = MIGRATIONS_DIR) -> list[Path]:
    """Return all numbered SQL migration files in execution order."""
    return sorted(migrations_dir.glob("*.sql"))


def run_migrations(
    database_url: str | None = None,
    *,
    migrations_dir: Path = MIGRATIONS_DIR,
) -> list[str]:
    """Apply any pending SQL migrations and return the versions applied in this run."""
    applied_now: list[str] = []
    with connect(database_url, register_pgvector=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version TEXT PRIMARY KEY,
                    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
            cur.execute("SELECT version FROM schema_migrations")
            already_applied = {row[0] for row in cur.fetchall()}

        conn.commit()

        for path in list_migration_files(migrations_dir):
            version = path.name
            if version in already_applied:
                continue
            sql = path.read_text(encoding="utf-8")
            with conn.cursor() as cur:
                cur.execute(sql)
                cur.execute(
                    "INSERT INTO schema_migrations (version) VALUES (%s) ON CONFLICT DO NOTHING",
                    (version,),
                )
            conn.commit()
            applied_now.append(version)

    return applied_now
