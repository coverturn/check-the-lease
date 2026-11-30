"""Abstract interface for retrieving rules and statute passages."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from engine.pipeline.models import Clause, RetrievedRule, StatutePassage


class RuleRetriever(ABC):
    """Retrieves pack rules and statute passages matching a clause or question."""

    @abstractmethod
    def retrieve(self, clause: Clause, jurisdiction: str | None) -> list[RetrievedRule]:
        """Return matching rules, scores, and statute passages for a clause and jurisdiction."""

    @abstractmethod
    def retrieve_for_query(
        self,
        query: str,
        jurisdiction: str | None,
        *,
        top_k_rules: int = 5,
        top_k_passages: int = 5,
    ) -> tuple[list[RetrievedRule], list[StatutePassage]]:
        """Return matching rules and statute passages for a free-text question."""
