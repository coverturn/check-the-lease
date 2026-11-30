"""Thin psycopg3 connection helper with optional pgvector type registration."""

from __future__ import annotations

import psycopg
from pgvector.psycopg import register_vector

from engine.db.config import require_database_url


def connect(
    database_url: str | None = None,
    *,
    register_pgvector: bool = True,
) -> psycopg.Connection[tuple[object, ...]]:
    """Open a PostgreSQL connection and optionally register the pgvector codec."""
    url = require_database_url(database_url)
    conn = psycopg.connect(url)
    if register_pgvector:
        try:
            register_vector(conn)
        except psycopg.ProgrammingError:
            # The vector extension may not exist yet before 001_initial_schema.sql runs.
            conn.rollback()
    return conn
