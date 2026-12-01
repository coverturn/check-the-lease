"""Rule retrieval interfaces, embedders, chunking, and implementations."""

from engine.retrieval.base import RuleRetriever
from engine.retrieval.chunking import StatuteChunk, chunk_statute
from engine.retrieval.embeddings import (
    DEFAULT_EMBEDDING_MODEL,
    EMBEDDING_DIMENSION,
    Embedder,
    FakeEmbedder,
    LocalEmbedder,
)
from engine.retrieval.factory import create_retriever, is_confirmed_only
from engine.retrieval.memory import InMemoryRuleRetriever
from engine.retrieval.pgvector import PgVectorRuleRetriever

__all__ = [
    "DEFAULT_EMBEDDING_MODEL",
    "EMBEDDING_DIMENSION",
    "Embedder",
    "FakeEmbedder",
    "InMemoryRuleRetriever",
    "LocalEmbedder",
    "PgVectorRuleRetriever",
    "RuleRetriever",
    "StatuteChunk",
    "chunk_statute",
    "create_retriever",
    "is_confirmed_only",
]
