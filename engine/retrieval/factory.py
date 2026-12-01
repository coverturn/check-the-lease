"""Configuration-driven factory choosing pgvector or in-memory retrieval."""

from __future__ import annotations

import os

from engine.db.config import get_database_url
from engine.packs.schema import Pack
from engine.retrieval.base import RuleRetriever
from engine.retrieval.embeddings import Embedder
from engine.retrieval.memory import InMemoryRuleRetriever
from engine.retrieval.pgvector import PgVectorRuleRetriever


def is_confirmed_only() -> bool:
    """Return True when the ``CONFIRMED_ONLY`` environment setting is enabled (default False)."""
    raw = os.environ.get("CONFIRMED_ONLY", "false").strip().lower()
    return raw in ("1", "true", "yes", "on")


def create_retriever(
    pack: Pack,
    *,
    database_url: str | None = None,
    embedder: Embedder | None = None,
    confirmed_only: bool | None = None,
) -> RuleRetriever:
    """Return PgVectorRuleRetriever when a DB URL is configured, else InMemoryRuleRetriever."""
    use_confirmed_only = is_confirmed_only() if confirmed_only is None else confirmed_only
    configured_url = database_url if database_url is not None else get_database_url()
    if configured_url:
        return PgVectorRuleRetriever(
            pack,
            database_url=configured_url,
            embedder=embedder,
            confirmed_only=use_confirmed_only,
        )
    return InMemoryRuleRetriever(pack, confirmed_only=use_confirmed_only)
