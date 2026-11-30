"""Rule retrieval interfaces, embedders, and implementations."""

from engine.retrieval.base import RuleRetriever
from engine.retrieval.embeddings import (
    DEFAULT_EMBEDDING_MODEL,
    EMBEDDING_DIMENSION,
    Embedder,
    FakeEmbedder,
    LocalEmbedder,
)
from engine.retrieval.memory import InMemoryRuleRetriever

__all__ = [
    "DEFAULT_EMBEDDING_MODEL",
    "EMBEDDING_DIMENSION",
    "Embedder",
    "FakeEmbedder",
    "InMemoryRuleRetriever",
    "LocalEmbedder",
    "RuleRetriever",
]
