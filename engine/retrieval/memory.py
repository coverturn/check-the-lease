"""In-memory rule retriever for day 1 (replaced by pgvector on day 2)."""

from __future__ import annotations

from typing import TYPE_CHECKING

from engine.packs.schema import Pack
from engine.retrieval.base import RuleRetriever

if TYPE_CHECKING:
    from engine.pipeline.models import Clause, RetrievedRule

EXACT_TYPE_SCORE = 1.0
UNCLASSIFIED_RULE_SCORE = 0.5


class InMemoryRuleRetriever(RuleRetriever):
    """Filters pack rules in memory by jurisdiction, then by clause type."""

    def __init__(self, pack: Pack) -> None:
        self._pack = pack

    def retrieve(self, clause: Clause, jurisdiction: str | None) -> list[RetrievedRule]:
        """Return rules for the jurisdiction matching the clause's type.

        Rules whose ``clause_types`` list is empty (for example when migration
        ran without a model key) are included at a lower fallback score so the
        pipeline can still check jurisdiction rules.
        """
        from engine.pipeline.models import RetrievedRule

        rules = self._pack.rules_for(jurisdiction)
        if not rules:
            return []

        clause_type = clause.clause_type.strip().lower()
        matches: list[RetrievedRule] = []
        for rule in rules:
            rule_types = [ct.strip().lower() for ct in rule.clause_types]
            if clause_type in rule_types:
                matches.append(RetrievedRule(rule=rule, score=EXACT_TYPE_SCORE))
            elif not rule_types:
                matches.append(RetrievedRule(rule=rule, score=UNCLASSIFIED_RULE_SCORE))

        matches.sort(key=lambda item: item.score, reverse=True)
        return matches
