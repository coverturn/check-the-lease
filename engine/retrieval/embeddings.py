"""Local open-weight sentence embedding interface, ONNX runner, and FakeEmbedder.

Model choice: ``BAAI/bge-small-en-v1.5`` (MIT licence, 384 dimensions, ~67 MB
ONNX download via ``fastembed``). Runs entirely in-process on CPU with no
external embedding API calls.
"""

from __future__ import annotations

import hashlib
import math
import os
import re
from abc import ABC, abstractmethod
from collections.abc import Sequence
from typing import Any

DEFAULT_EMBEDDING_MODEL = "BAAI/bge-small-en-v1.5"
EMBEDDING_DIMENSION = 384
DEFAULT_EMBED_BATCH_SIZE = 8

_TOKEN_PATTERN = re.compile(r"[a-z0-9]+")


def _l2_normalise(vec: list[float]) -> list[float]:
    """Scale a vector to unit L2 norm; fall back to [1, 0, ...] if all zeros."""
    norm = math.sqrt(sum(v * v for v in vec))
    if norm == 0.0:
        out = [0.0] * len(vec)
        if out:
            out[0] = 1.0
        return out
    return [v / norm for v in vec]


class Embedder(ABC):
    """Minimal interface that turns a list of texts into dense float vectors."""

    @property
    @abstractmethod
    def dimension(self) -> int:
        """Return the fixed dimensionality of vectors produced by this embedder."""

    @abstractmethod
    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        """Embed each text in ``texts`` into a fixed-size float vector."""


class LocalEmbedder(Embedder):
    """Runs an open-weight sentence-embedding model locally via ONNX Runtime."""

    def __init__(
        self,
        model_name: str = DEFAULT_EMBEDDING_MODEL,
        *,
        dimension: int = EMBEDDING_DIMENSION,
        cache_dir: str | None = None,
        batch_size: int = DEFAULT_EMBED_BATCH_SIZE,
    ) -> None:
        self.model_name = model_name
        self._dimension = dimension
        self._batch_size = max(1, batch_size)
        resolved_cache = (
            cache_dir
            if cache_dir is not None
            else (os.environ.get("FASTEMBED_CACHE_PATH", "").strip() or None)
        )
        self._cache_dir = resolved_cache
        self._model: Any = None

    @property
    def dimension(self) -> int:
        return self._dimension

    def _get_model(self) -> Any:
        if self._model is None:
            from fastembed import TextEmbedding

            kwargs: dict[str, Any] = {"model_name": self.model_name}
            if self._cache_dir is not None:
                kwargs["cache_dir"] = self._cache_dir
            if os.environ.get("K_SERVICE") or os.environ.get("CLOUD_RUN_JOB"):
                kwargs["threads"] = 1
            self._model = TextEmbedding(**kwargs)
        return self._model

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        """Embed texts locally in small batches so memory stays bounded in 1-CPU containers."""
        if not texts:
            return []
        model = self._get_model()
        vectors = model.embed(list(texts), batch_size=self._batch_size)
        return [_l2_normalise([float(x) for x in vec]) for vec in vectors]


class FakeEmbedder(Embedder):
    """Deterministic, zero-download feature-hashing embedder for offline tests."""

    def __init__(self, dimension: int = EMBEDDING_DIMENSION) -> None:
        if dimension < 1:
            raise ValueError("dimension must be >= 1")
        self._dimension = dimension

    @property
    def dimension(self) -> int:
        return self._dimension

    def _embed_one(self, text: str) -> list[float]:
        vec = [0.0] * self._dimension
        tokens = _TOKEN_PATTERN.findall(text.lower())
        features: list[str] = list(tokens)
        for token in tokens:
            if len(token) >= 4:
                for idx in range(len(token) - 2):
                    features.append(f"3g:{token[idx : idx + 3]}")
        for idx in range(len(tokens) - 1):
            features.append(f"bi:{tokens[idx]}_{tokens[idx + 1]}")

        for feature in features:
            digest = hashlib.sha256(feature.encode("utf-8")).digest()
            bucket = int.from_bytes(digest[:4], "big") % self._dimension
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            weight = 2.0 if not feature.startswith("3g:") else 0.5
            vec[bucket] += sign * weight

        return _l2_normalise(vec)

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        """Return deterministic unit vectors for each input text."""
        return [self._embed_one(text) for text in texts]
