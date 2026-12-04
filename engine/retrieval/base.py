"""Abstract interface for retrieving rules and statute passages."""

from __future__ import annotations

import os
from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from engine.pipeline.models import Clause, RetrievedRule, StatutePassage

_CONFIRMED_ONLY_FALSE_VALUES = frozenset({"0", "false", "no", "off"})


def is_confirmed_only() -> bool:
    """Return True unless ``CONFIRMED_ONLY`` is explicitly set to a false value.

    Fails closed: unset, empty, or unrecognized values return True so unconfirmed
    or retired rules are never served by accident.
    """
    raw = os.environ.get("CONFIRMED_ONLY")
    if raw is None:
        return True
    return raw.strip().lower() not in _CONFIRMED_ONLY_FALSE_VALUES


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
