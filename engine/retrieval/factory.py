"""Configuration-driven factory choosing pgvector or in-memory retrieval."""

from __future__ import annotations

from engine.db.config import get_database_url
from engine.packs.schema import Pack
from engine.retrieval.base import RuleRetriever, is_confirmed_only
from engine.retrieval.embeddings import Embedder
from engine.retrieval.memory import InMemoryRuleRetriever
from engine.retrieval.pgvector import PgVectorRuleRetriever

__all__ = ["create_retriever", "is_confirmed_only"]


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
