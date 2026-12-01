"""Idempotent loader that embeds a rule pack and upserts it into PostgreSQL."""

from __future__ import annotations

import gc
import logging
import resource
import sys
from collections.abc import Sequence

from pydantic import BaseModel

from engine.db.connection import connect
from engine.packs.schema import Pack, Rule
from engine.retrieval.chunking import StatuteChunk, chunk_statute
from engine.retrieval.embeddings import Embedder

logger = logging.getLogger(__name__)

DEFAULT_EMBED_BATCH_SIZE = 32


def _peak_memory_mb() -> float:
    """Return process peak resident set size in MiB (Linux reports KiB, macOS reports bytes)."""
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    if sys.platform == "darwin":
        return round(rss / (1024 * 1024), 1)
    return round(rss / 1024, 1)


def _embed_in_batches(
    texts: Sequence[str],
    embedder: Embedder,
    *,
    batch_size: int = DEFAULT_EMBED_BATCH_SIZE,
) -> list[list[float]]:
    """Embed texts in bounded batches and reclaim memory between batches."""
    vectors: list[list[float]] = []
    if not texts:
        return vectors
    step = max(1, batch_size)
    for start in range(0, len(texts), step):
        batch = list(texts[start : start + step])
        vectors.extend(embedder.embed(batch))
        gc.collect()
    return vectors


class LoadPackSummary(BaseModel):
    """Counts reported after loading a pack into the database."""

    pack_id: str
    pack_version: str
    jurisdictions: int
    rules: int
    statute_chunks: int
    programs: int
    peak_memory_mb: float = 0.0

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, LoadPackSummary):
            return NotImplemented
        return (
            self.pack_id,
            self.pack_version,
            self.jurisdictions,
            self.rules,
            self.statute_chunks,
            self.programs,
        ) == (
            other.pack_id,
            other.pack_version,
            other.jurisdictions,
            other.rules,
            other.statute_chunks,
            other.programs,
        )


def _rule_embedding_text(rule: Rule) -> str:
    """Build the text string embedded for a rule."""
    body = rule.text or ""
    if rule.citation:
        return f"{body} ({rule.citation})"
    return body


def _chunk_embedding_text(chunk: StatuteChunk) -> str:
    """Build the text string embedded for a statute chunk, always including citation."""
    prefix = f"{chunk.citation} {chunk.subsection}".strip()
    return f"{prefix}: {chunk.content}"


def load_pack_into_db(
    pack: Pack,
    embedder: Embedder,
    database_url: str | None = None,
    *,
    embed_batch_size: int = DEFAULT_EMBED_BATCH_SIZE,
) -> LoadPackSummary:
    """Embed all rules and statute chunks in ``pack`` and upsert them idempotently."""
    pack_id = pack.config.id
    pack_version = pack.version_tag()

    rule_rows: list[tuple[str, Rule]] = []
    retired_rows: list[tuple[str, Rule]] = []
    for code, rules in sorted(pack.rules.items()):
        for rule in rules:
            if rule.is_inactive:
                retired_rows.append((code, rule))
                continue
            rule_rows.append((code, rule))

    rule_vectors = _embed_in_batches(
        [_rule_embedding_text(rule) for _, rule in rule_rows],
        embedder,
        batch_size=embed_batch_size,
    )

    all_chunks: list[StatuteChunk] = []
    for statute_ref in sorted(pack.statutes):
        all_chunks.extend(chunk_statute(pack.statutes[statute_ref]))

    chunk_vectors = _embed_in_batches(
        [_chunk_embedding_text(chunk) for chunk in all_chunks],
        embedder,
        batch_size=embed_batch_size,
    )

    program_count = 0
    with connect(database_url) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO pack_metadata (pack_id, pack_version, contract_type, loaded_at)
                VALUES (%s, %s, %s, NOW())
                ON CONFLICT (pack_id) DO UPDATE SET
                    pack_version = EXCLUDED.pack_version,
                    contract_type = EXCLUDED.contract_type,
                    loaded_at = NOW()
                """,
                (pack_id, pack_version, pack.config.contract_type),
            )

            for code, name in sorted(pack.config.jurisdictions.items()):
                cur.execute(
                    """
                    INSERT INTO jurisdictions (code, pack_id, name)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (code) DO UPDATE SET
                        pack_id = EXCLUDED.pack_id,
                        name = EXCLUDED.name
                    """,
                    (code, pack_id, name),
                )

            for (code, rule), vector in zip(rule_rows, rule_vectors, strict=True):
                effective_status = "confirmed" if rule.is_confirmed else "not_confirmed"
                effective_checked = (
                    rule.effective_last_checked.isoformat()
                    if rule.effective_last_checked is not None
                    else None
                )
                cur.execute(
                    """
                    INSERT INTO rules (
                        id, pack_id, jurisdiction_code, text, citation,
                        clause_types, statute_refs, applies_to,
                        verification_status, checked_on, source_url, checked_by, template,
                        status, last_checked, plain, plain_es, full_es, gaps,
                        approval_stage, review_by, review_reason,
                        embedding, updated_at
                    )
                    VALUES (
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW()
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        pack_id = EXCLUDED.pack_id,
                        jurisdiction_code = EXCLUDED.jurisdiction_code,
                        text = EXCLUDED.text,
                        citation = EXCLUDED.citation,
                        clause_types = EXCLUDED.clause_types,
                        statute_refs = EXCLUDED.statute_refs,
                        applies_to = EXCLUDED.applies_to,
                        verification_status = EXCLUDED.verification_status,
                        checked_on = EXCLUDED.checked_on,
                        source_url = EXCLUDED.source_url,
                        checked_by = EXCLUDED.checked_by,
                        template = EXCLUDED.template,
                        status = EXCLUDED.status,
                        last_checked = EXCLUDED.last_checked,
                        plain = EXCLUDED.plain,
                        plain_es = EXCLUDED.plain_es,
                        full_es = EXCLUDED.full_es,
                        gaps = EXCLUDED.gaps,
                        approval_stage = EXCLUDED.approval_stage,
                        review_by = EXCLUDED.review_by,
                        review_reason = EXCLUDED.review_reason,
                        embedding = EXCLUDED.embedding,
                        updated_at = NOW()
                    """,
                    (
                        rule.id,
                        pack_id,
                        code,
                        rule.text or "",
                        rule.citation,
                        rule.clause_types,
                        rule.statute_refs,
                        rule.applies_to,
                        rule.verification.status,
                        rule.verification.checked_on.isoformat()
                        if rule.verification.checked_on
                        else None,
                        rule.effective_source_url,
                        rule.verification.checked_by,
                        rule.template,
                        effective_status,
                        effective_checked,
                        rule.plain,
                        rule.plain_es,
                        rule.full_es,
                        rule.gaps,
                        rule.approval_stage,
                        rule.review_by.isoformat() if rule.review_by is not None else None,
                        rule.review_reason,
                        vector,
                    ),
                )

            # Remove stale or retired rules no longer active in this pack (audit finding 17).
            active_rule_ids = [rule.id for _, rule in rule_rows]
            if active_rule_ids:
                cur.execute(
                    """
                    DELETE FROM rules
                    WHERE pack_id = %s AND NOT (id = ANY(%s))
                    """,
                    (pack_id, active_rule_ids),
                )
            else:
                cur.execute("DELETE FROM rules WHERE pack_id = %s", (pack_id,))

            # Track retired/superseded rules separately so DB coverage totals include them
            # while active vector search remains strictly scoped to ``rules``.
            for code, rule in retired_rows:
                effective_checked = (
                    rule.effective_last_checked.isoformat()
                    if rule.effective_last_checked is not None
                    else None
                )
                cur.execute(
                    """
                    INSERT INTO retired_rules (
                        id, pack_id, jurisdiction_code, verification_status,
                        superseded_by, last_checked, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, NOW())
                    ON CONFLICT (id) DO UPDATE SET
                        pack_id = EXCLUDED.pack_id,
                        jurisdiction_code = EXCLUDED.jurisdiction_code,
                        verification_status = EXCLUDED.verification_status,
                        superseded_by = EXCLUDED.superseded_by,
                        last_checked = EXCLUDED.last_checked,
                        updated_at = NOW()
                    """,
                    (
                        rule.id,
                        pack_id,
                        code,
                        rule.verification.status,
                        rule.superseded_by,
                        effective_checked,
                    ),
                )
            retired_rule_ids = [rule.id for _, rule in retired_rows]
            if retired_rule_ids:
                cur.execute(
                    """
                    DELETE FROM retired_rules
                    WHERE pack_id = %s AND NOT (id = ANY(%s))
                    """,
                    (pack_id, retired_rule_ids),
                )
            else:
                cur.execute("DELETE FROM retired_rules WHERE pack_id = %s", (pack_id,))

            chunks_by_ref: dict[str, list[str]] = {}
            for chunk, vector in zip(all_chunks, chunk_vectors, strict=True):
                chunks_by_ref.setdefault(chunk.statute_ref, []).append(chunk.id)
                cur.execute(
                    """
                    INSERT INTO statute_chunks (
                        id, pack_id, jurisdiction_code, statute_ref, citation,
                        subsection, chunk_index, content, source_url, date_fetched,
                        embedding, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW())
                    ON CONFLICT (id) DO UPDATE SET
                        pack_id = EXCLUDED.pack_id,
                        jurisdiction_code = EXCLUDED.jurisdiction_code,
                        statute_ref = EXCLUDED.statute_ref,
                        citation = EXCLUDED.citation,
                        subsection = EXCLUDED.subsection,
                        chunk_index = EXCLUDED.chunk_index,
                        content = EXCLUDED.content,
                        source_url = EXCLUDED.source_url,
                        date_fetched = EXCLUDED.date_fetched,
                        embedding = EXCLUDED.embedding,
                        updated_at = NOW()
                    """,
                    (
                        chunk.id,
                        pack_id,
                        chunk.jurisdiction_code,
                        chunk.statute_ref,
                        chunk.citation,
                        chunk.subsection,
                        chunk.chunk_index,
                        chunk.content,
                        chunk.source_url,
                        chunk.date_fetched,
                        vector,
                    ),
                )

            # Remove obsolete trailing chunks and statutes no longer in this pack.
            for statute_ref, active_ids in chunks_by_ref.items():
                cur.execute(
                    """
                    DELETE FROM statute_chunks
                    WHERE statute_ref = %s AND NOT (id = ANY(%s))
                    """,
                    (statute_ref, active_ids),
                )
            active_refs = sorted(chunks_by_ref)
            if active_refs:
                cur.execute(
                    """
                    DELETE FROM statute_chunks
                    WHERE pack_id = %s AND NOT (statute_ref = ANY(%s))
                    """,
                    (pack_id, active_refs),
                )
            else:
                cur.execute("DELETE FROM statute_chunks WHERE pack_id = %s", (pack_id,))

            active_program_ids: list[str] = []
            for code, programs in sorted(pack.programs.items()):
                for idx, prog in enumerate(programs, start=1):
                    program_id = f"{pack_id}.{code}.{idx:03d}"
                    active_program_ids.append(program_id)
                    cur.execute(
                        """
                        INSERT INTO programs (
                            id, pack_id, jurisdiction_code, name, org, who, what, category
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (id) DO UPDATE SET
                            pack_id = EXCLUDED.pack_id,
                            jurisdiction_code = EXCLUDED.jurisdiction_code,
                            name = EXCLUDED.name,
                            org = EXCLUDED.org,
                            who = EXCLUDED.who,
                            what = EXCLUDED.what,
                            category = EXCLUDED.category
                        """,
                        (
                            program_id,
                            pack_id,
                            code,
                            prog.name,
                            prog.org,
                            prog.who,
                            prog.what,
                            prog.category,
                        ),
                    )
                    program_count += 1

            if active_program_ids:
                cur.execute(
                    """
                    DELETE FROM programs
                    WHERE pack_id = %s AND NOT (id = ANY(%s))
                    """,
                    (pack_id, active_program_ids),
                )
            else:
                cur.execute("DELETE FROM programs WHERE pack_id = %s", (pack_id,))

        conn.commit()

    peak_mb = _peak_memory_mb()
    logger.info(
        "Loaded pack into database",
        extra={
            "event": "load_pack_complete",
            "pack_id": pack_id,
            "pack_version": pack_version,
            "jurisdictions": len(pack.config.jurisdictions),
            "rules": len(rule_rows),
            "statute_chunks": len(all_chunks),
            "peak_memory_mb": peak_mb,
        },
    )
    return LoadPackSummary(
        pack_id=pack_id,
        pack_version=pack_version,
        jurisdictions=len(pack.config.jurisdictions),
        rules=len(rule_rows),
        statute_chunks=len(all_chunks),
        programs=program_count,
        peak_memory_mb=peak_mb,
    )
