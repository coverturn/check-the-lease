"""Environment-driven database configuration helpers."""

from __future__ import annotations

import os

DEFAULT_LOCAL_DATABASE_URL = "postgresql://ctl@127.0.0.1:5432/check_the_lease"


def get_database_url() -> str | None:
    """Return DATABASE_URL if configured in the environment, else None.

    When None is returned, the engine uses the in-memory retriever.
    """
    value = os.environ.get("DATABASE_URL", "").strip()
    return value or None


def require_database_url(database_url: str | None = None) -> str:
    """Return an explicit URL, DATABASE_URL, or the safe local Docker default."""
    if database_url and database_url.strip():
        return database_url.strip()
    configured = get_database_url()
    if configured is not None:
        return configured
    host = os.environ.get("PGHOST", "127.0.0.1").strip() or "127.0.0.1"
    port = os.environ.get("PGPORT", "5432").strip() or "5432"
    user = os.environ.get("POSTGRES_USER", "ctl").strip() or "ctl"
    dbname = os.environ.get("POSTGRES_DB", "check_the_lease").strip() or "check_the_lease"
    password = os.environ.get("POSTGRES_PASSWORD", "").strip()
    if password:
        return f"postgresql://{user}:{password}@{host}:{port}/{dbname}"
    return f"postgresql://{user}@{host}:{port}/{dbname}"
