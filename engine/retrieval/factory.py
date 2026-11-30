"""Configuration-driven factory choosing pgvector or in-memory retrieval."""

from __future__ import annotations

from engine.db.config import get_database_url
from engine.packs.schema import Pack
from engine.retrieval.base import RuleRetriever
from engine.retrieval.embeddings import Embedder
from engine.retrieval.memory import InMemoryRuleRetriever
from engine.retrieval.pgvector import PgVectorRuleRetriever


def create_retriever(
    pack: Pack,
    *,
    database_url: str | None = None,
    embedder: Embedder | None = None,
) -> RuleRetriever:
    """Return PgVectorRuleRetriever when a DB URL is configured, else InMemoryRuleRetriever."""
    configured_url = database_url if database_url is not None else get_database_url()
    if configured_url:
        return PgVectorRuleRetriever(pack, database_url=configured_url, embedder=embedder)
    return InMemoryRuleRetriever(pack)
