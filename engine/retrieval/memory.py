"""In-memory rule retriever used when no database is configured."""

from __future__ import annotations

import os
from typing import TYPE_CHECKING

from engine.packs.schema import Pack
from engine.retrieval.base import RuleRetriever
from engine.retrieval.chunking import chunk_statute
from engine.retrieval.embeddings import FakeEmbedder

if TYPE_CHECKING:
    from engine.pipeline.models import Clause, RetrievedRule, StatutePassage

EXACT_TYPE_SCORE = 1.0
UNCLASSIFIED_RULE_SCORE = 0.5
MIN_QUERY_SIMILARITY = 0.05


def _env_confirmed_only() -> bool:
    return os.environ.get("CONFIRMED_ONLY", "false").strip().lower() in ("1", "true", "yes", "on")


def _dot(a: list[float], b: list[float]) -> float:
    """Compute cosine similarity between two unit-normalised vectors."""
    return max(0.0, min(1.0, sum(x * y for x, y in zip(a, b, strict=True))))


class InMemoryRuleRetriever(RuleRetriever):
    """Filters pack rules in memory by jurisdiction, then by clause type."""

    def __init__(self, pack: Pack, *, confirmed_only: bool | None = None) -> None:
        self._pack = pack
        self._embedder = FakeEmbedder()
        self._confirmed_only = confirmed_only

    def _only_confirmed(self) -> bool:
        if self._confirmed_only is not None:
            return self._confirmed_only
        return _env_confirmed_only()

    def _passages_for_refs(
        self,
        query_vec: list[float],
        statute_refs: list[str],
        top_k: int = 3,
    ) -> list[StatutePassage]:
        from engine.pipeline.models import StatutePassage

        chunks = []
        for ref in statute_refs:
            doc = self._pack.statutes.get(ref)
            if doc is not None:
                chunks.extend(chunk_statute(doc))
        if not chunks:
            return []

        chunk_vecs = self._embedder.embed(
            [f"{c.citation} {c.subsection}: {c.content}" for c in chunks]
        )
        scored = [
            StatutePassage(
                statute_ref=chunk.statute_ref,
                citation=chunk.citation,
                subsection=chunk.subsection,
                content=chunk.content,
                score=round(_dot(query_vec, vec), 4),
            )
            for chunk, vec in zip(chunks, chunk_vecs, strict=True)
        ]
        scored.sort(key=lambda item: item.score, reverse=True)
        return scored[:top_k]

    def retrieve(self, clause: Clause, jurisdiction: str | None) -> list[RetrievedRule]:
        """Return rules for the jurisdiction matching the clause's type.

        Rules whose ``clause_types`` list is empty (for example when migration
        ran without a model key) are included at a lower fallback score so the
        pipeline can still check jurisdiction rules.
        """
        from engine.pipeline.models import RetrievedRule

        rules = self._pack.active_rules_for(jurisdiction)
        if self._only_confirmed():
            rules = [r for r in rules if r.is_confirmed]
        if not rules:
            return []

        query_text = (
            f"{clause.label} ({clause.clause_type}): {clause.value}. {clause.original_quote}"
        )
        query_vec = self._embedder.embed([query_text])[0]

        clause_type = clause.clause_type.strip().lower()
        matches: list[RetrievedRule] = []
        for rule in rules:
            rule_types = [ct.strip().lower() for ct in rule.clause_types]
            if clause_type in rule_types:
                score = EXACT_TYPE_SCORE
            elif not rule_types:
                score = UNCLASSIFIED_RULE_SCORE
            else:
                continue

            passages = (
                self._passages_for_refs(query_vec, rule.statute_refs)
                if rule.statute_refs
                else []
            )
            matches.append(RetrievedRule(rule=rule, score=score, statute_passages=passages))

        matches.sort(key=lambda item: item.score, reverse=True)
        return matches

    def retrieve_for_query(
        self,
        query: str,
        jurisdiction: str | None,
        *,
        top_k_rules: int = 5,
        top_k_passages: int = 5,
    ) -> tuple[list[RetrievedRule], list[StatutePassage]]:
        """Rank in-memory jurisdiction rules and statute chunks by cosine similarity."""
        from engine.pipeline.models import RetrievedRule, StatutePassage

        code = self._pack.resolve_jurisdiction(jurisdiction)
        rules = self._pack.active_rules_for(code)
        if self._only_confirmed():
            rules = [r for r in rules if r.is_confirmed]
        if not rules or not query.strip():
            return [], []

        query_vec = self._embedder.embed([query])[0]
        rule_texts = [
            f"{r.text or ''} ({r.citation})" if r.citation else (r.text or "") for r in rules
        ]
        rule_vecs = self._embedder.embed(rule_texts)

        ranked_rules: list[RetrievedRule] = []
        for rule, vec in zip(rules, rule_vecs, strict=True):
            score = round(_dot(query_vec, vec), 4)
            if score < MIN_QUERY_SIMILARITY:
                continue
            passages = (
                self._passages_for_refs(query_vec, rule.statute_refs)
                if rule.statute_refs
                else []
            )
            ranked_rules.append(
                RetrievedRule(rule=rule, score=score, statute_passages=passages)
            )
        ranked_rules.sort(key=lambda item: item.score, reverse=True)
        top_rules = ranked_rules[:top_k_rules]

        all_chunks = []
        for doc in self._pack.statutes.values():
            if doc.jurisdiction_code == code:
                all_chunks.extend(chunk_statute(doc))
        top_passages: list[StatutePassage] = []
        if all_chunks:
            chunk_vecs = self._embedder.embed(
                [f"{c.citation} {c.subsection}: {c.content}" for c in all_chunks]
            )
            scored_passages = [
                StatutePassage(
                    statute_ref=chunk.statute_ref,
                    citation=chunk.citation,
                    subsection=chunk.subsection,
                    content=chunk.content,
                    score=round(_dot(query_vec, vec), 4),
                )
                for chunk, vec in zip(all_chunks, chunk_vecs, strict=True)
            ]
            scored_passages = [p for p in scored_passages if p.score >= MIN_QUERY_SIMILARITY]
            scored_passages.sort(key=lambda item: item.score, reverse=True)
            top_passages = scored_passages[:top_k_passages]

        return top_rules, top_passages
