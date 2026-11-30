"""Abstract interface for retrieving rules relevant to a clause."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from engine.pipeline.models import Clause, RetrievedRule


class RuleRetriever(ABC):
    """Retrieves pack rules matching a clause and jurisdiction, with scores."""

    @abstractmethod
    def retrieve(self, clause: Clause, jurisdiction: str | None) -> list[RetrievedRule]:
        """Return matching rules and relevance scores for the given clause and jurisdiction."""
