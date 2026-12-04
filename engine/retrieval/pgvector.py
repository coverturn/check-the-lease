"""PostgreSQL + pgvector implementation of RuleRetriever."""

from __future__ import annotations

import logging
from datetime import date
from typing import TYPE_CHECKING, Any

from engine.db.connection import connect
from engine.packs.schema import Pack, Rule
from engine.retrieval.base import RuleRetriever, is_confirmed_only
from engine.retrieval.embeddings import Embedder, LocalEmbedder

logger = logging.getLogger(__name__)

if TYPE_CHECKING:
    from engine.pipeline.models import Clause, RetrievedRule, StatutePassage


class PgVectorRuleRetriever(RuleRetriever):
    """Retrieves rules and statute passages from PostgreSQL using pgvector cosine similarity."""

    def __init__(
        self,
        pack: Pack,
        *,
        database_url: str | None = None,
        embedder: Embedder | None = None,
        top_k_rules: int = 5,
        top_k_passages_per_rule: int = 3,
        confirmed_only: bool | None = None,
    ) -> None:
        self._pack = pack
        self._database_url = database_url
        self._embedder = embedder if embedder is not None else LocalEmbedder()
        self._top_k_rules = top_k_rules
        self._top_k_passages_per_rule = top_k_passages_per_rule
        self._confirmed_only = confirmed_only
        self._version_checked = False
        self._pack_rules: dict[str, Rule] = {
            rule.id: rule for rules in pack.rules.values() for rule in rules
        }

    def _only_confirmed(self) -> bool:
        if self._confirmed_only is not None:
            return self._confirmed_only
        return is_confirmed_only()

    def _hydrate_rule(self, row: Any) -> Rule:
        """Build a Rule from a SQL row while preserving pack verification and template metadata."""
        rule_id = str(row[0])
        has_extra = len(row) >= 11
        has_stage = len(row) >= 14
        has_status = len(row) >= 15
        plain = row[7] if has_extra else None
        plain_es = row[8] if has_extra else None
        full_es = row[9] if has_extra else None
        gaps = list(row[10] or []) if has_extra else []
        raw_stage = row[11] if has_stage else None
        approval_stage = raw_stage if raw_stage in ("provisional", "final") else None
        raw_review_by = row[12] if has_stage else None
        review_by: date | None = None
        if isinstance(raw_review_by, date):
            review_by = raw_review_by
        elif isinstance(raw_review_by, str) and raw_review_by.strip():
            try:
                review_by = date.fromisoformat(raw_review_by.strip())
            except ValueError:
                review_by = None
        review_reason = str(row[13]) if has_stage and row[13] is not None else None
        raw_status = row[14] if has_status else None
        status = (
            raw_status
            if raw_status in ("confirmed", "not_confirmed", "retired")
            else None
        )

        pack_rule = self._pack_rules.get(rule_id)
        if pack_rule is not None:
            updates: dict[str, Any] = {
                "text": row[1],
                "citation": row[2],
                "clause_types": list(row[3] or []),
                "statute_refs": list(row[4] or []),
                "applies_to": list(row[5] or ["renter", "landlord"]),
            }
            if has_extra:
                if plain is not None:
                    updates["plain"] = plain
                if plain_es is not None:
                    updates["plain_es"] = plain_es
                if full_es is not None:
                    updates["full_es"] = full_es
                if gaps:
                    updates["gaps"] = gaps
            if has_stage:
                if approval_stage is not None:
                    updates["approval_stage"] = approval_stage
                if review_by is not None:
                    updates["review_by"] = review_by
                if review_reason is not None:
                    updates["review_reason"] = review_reason
            if status is not None:
                updates["status"] = status
                if status == "retired":
                    updates["retired"] = True
            return pack_rule.model_copy(update=updates)
        return Rule(
            id=rule_id,
            plain=plain,
            plain_es=plain_es,
            text=row[1],
            full_es=full_es,
            gaps=gaps,
            citation=row[2],
            clause_types=list(row[3] or []),
            statute_refs=list(row[4] or []),
            applies_to=list(row[5] or ["renter", "landlord"]),
            status=status or "not_confirmed",
            retired=(status == "retired"),
            approval_stage=approval_stage,
            review_by=review_by,
            review_reason=review_reason,
        )

    def check_pack_version(self, cur: Any) -> bool:
        """Compare DB pack_metadata.pack_version against the loaded pack version tag."""
        expected = self._pack.version_tag()
        cur.execute(
            "SELECT pack_version FROM pack_metadata WHERE pack_id = %s",
            (self._pack.config.id,),
        )
        row = cur.fetchone()
        loaded = str(row[0]) if row and row[0] else None
        if loaded != expected:
            logger.warning(
                "Database pack version mismatch (db=%s, pack=%s); re-run load-pack",
                loaded,
                expected,
                extra={"event": "pack_version_mismatch"},
            )
            return False
        return True

    def _fetch_passages(
        self,
        cur: Any,
        query_vec: list[float],
        jurisdiction_code: str,
        statute_refs: list[str],
        limit: int,
    ) -> list[StatutePassage]:
        from engine.pipeline.models import StatutePassage

        if not statute_refs:
            return []
        cur.execute(
            """
            SELECT statute_ref, citation, subsection, content,
                   GREATEST(0.0, LEAST(1.0, 1.0 - (embedding <=> %s::vector))) AS score
            FROM statute_chunks
            WHERE jurisdiction_code = %s
              AND statute_ref = ANY(%s)
              AND embedding IS NOT NULL
            ORDER BY embedding <=> %s::vector
            LIMIT %s
            """,
            (query_vec, jurisdiction_code, statute_refs, query_vec, limit),
        )
        rows = cur.fetchall()
        return [
            StatutePassage(
                statute_ref=row[0],
                citation=row[1],
                subsection=row[2] or "",
                content=row[3],
                score=round(float(row[4]), 4),
            )
            for row in rows
        ]

    def retrieve(self, clause: Clause, jurisdiction: str | None) -> list[RetrievedRule]:
        """Filter by jurisdiction and clause_type, then rank rules and passages by cosine score."""
        from engine.pipeline.models import RetrievedRule

        code = self._pack.resolve_jurisdiction(jurisdiction)
        if code is None:
            return []

        query_text = (
            f"{clause.label} ({clause.clause_type}): {clause.value}. {clause.original_quote}"
        )
        query_vec = self._embedder.embed([query_text])[0]
        clause_type = clause.clause_type.strip().lower()

        results: list[RetrievedRule] = []
        with connect(self._database_url) as conn:
            with conn.cursor() as cur:
                if not self._version_checked:
                    self.check_pack_version(cur)
                    self._version_checked = True
                fetch_limit = (
                    max(self._top_k_rules * 4, 25) if self._only_confirmed() else self._top_k_rules
                )
                cur.execute(
                    """
                    SELECT id, text, citation, clause_types, statute_refs, applies_to,
                           GREATEST(0.0, LEAST(1.0, 1.0 - (embedding <=> %s::vector))) AS score,
                           plain, plain_es, full_es, gaps,
                           approval_stage, review_by, review_reason, status
                    FROM rules
                    WHERE jurisdiction_code = %s
                      AND embedding IS NOT NULL
                      AND (cardinality(clause_types) = 0 OR %s = ANY(clause_types))
                    ORDER BY embedding <=> %s::vector
                    LIMIT %s
                    """,
                    (query_vec, code, clause_type, query_vec, fetch_limit),
                )
                rule_rows: list[Any] = cur.fetchall()

                only_confirmed = self._only_confirmed()
                for row in rule_rows:
                    rule = self._hydrate_rule(row)
                    if rule.is_inactive:
                        continue
                    if only_confirmed and not rule.is_confirmed:
                        continue
                    score = round(float(row[6]), 4)
                    passages = self._fetch_passages(
                        cur,
                        query_vec,
                        code,
                        rule.statute_refs,
                        self._top_k_passages_per_rule,
                    )
                    results.append(
                        RetrievedRule(rule=rule, score=score, statute_passages=passages)
                    )
                    if len(results) >= self._top_k_rules:
                        break

        return results

    def retrieve_for_query(
        self,
        query: str,
        jurisdiction: str | None,
        *,
        top_k_rules: int = 5,
        top_k_passages: int = 5,
    ) -> tuple[list[RetrievedRule], list[StatutePassage]]:
        """Rank rules and statute chunks for a free-text question using pgvector."""
        from engine.pipeline.models import RetrievedRule, StatutePassage

        code = self._pack.resolve_jurisdiction(jurisdiction)
        if code is None or not query.strip():
            return [], []

        query_vec = self._embedder.embed([query])[0]
        retrieved_rules: list[RetrievedRule] = []
        retrieved_passages: list[StatutePassage] = []

        with connect(self._database_url) as conn:
            with conn.cursor() as cur:
                if not self._version_checked:
                    self.check_pack_version(cur)
                    self._version_checked = True
                only_confirmed = self._only_confirmed()
                query_limit = max(top_k_rules * 4, 25) if only_confirmed else top_k_rules
                cur.execute(
                    """
                    SELECT id, text, citation, clause_types, statute_refs, applies_to,
                           GREATEST(0.0, LEAST(1.0, 1.0 - (embedding <=> %s::vector))) AS score,
                           plain, plain_es, full_es, gaps,
                           approval_stage, review_by, review_reason, status
                    FROM rules
                    WHERE jurisdiction_code = %s
                      AND embedding IS NOT NULL
                    ORDER BY embedding <=> %s::vector
                    LIMIT %s
                    """,
                    (query_vec, code, query_vec, query_limit),
                )
                query_rule_rows: list[Any] = cur.fetchall()
                for row in query_rule_rows:
                    rule = self._hydrate_rule(row)
                    if rule.is_inactive:
                        continue
                    if only_confirmed and not rule.is_confirmed:
                        continue
                    score = round(float(row[6]), 4)
                    passages = self._fetch_passages(
                        cur,
                        query_vec,
                        code,
                        rule.statute_refs,
                        self._top_k_passages_per_rule,
                    )
                    retrieved_rules.append(
                        RetrievedRule(rule=rule, score=score, statute_passages=passages)
                    )
                    if len(retrieved_rules) >= top_k_rules:
                        break

                cur.execute(
                    """
                    SELECT statute_ref, citation, subsection, content,
                           GREATEST(0.0, LEAST(1.0, 1.0 - (embedding <=> %s::vector))) AS score
                    FROM statute_chunks
                    WHERE jurisdiction_code = %s
                      AND embedding IS NOT NULL
                    ORDER BY embedding <=> %s::vector
                    LIMIT %s
                    """,
                    (query_vec, code, query_vec, top_k_passages),
                )
                passage_rows: list[Any] = cur.fetchall()
                for row in passage_rows:
                    retrieved_passages.append(
                        StatutePassage(
                            statute_ref=row[0],
                            citation=row[1],
                            subsection=row[2] or "",
                            content=row[3],
                            score=round(float(row[4]), 4),
                        )
                    )

        return retrieved_rules, retrieved_passages
