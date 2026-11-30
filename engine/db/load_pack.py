"""Idempotent loader that embeds a rule pack and upserts it into PostgreSQL."""

from __future__ import annotations

from pydantic import BaseModel

from engine.db.connection import connect
from engine.packs.schema import Pack, Rule
from engine.retrieval.chunking import StatuteChunk, chunk_statute
from engine.retrieval.embeddings import Embedder


class LoadPackSummary(BaseModel):
    """Counts reported after loading a pack into the database."""

    pack_id: str
    pack_version: str
    jurisdictions: int
    rules: int
    statute_chunks: int
    programs: int


def _rule_embedding_text(rule: Rule) -> str:
    """Build the text string embedded for a rule."""
    if rule.citation:
        return f"{rule.text} ({rule.citation})"
    return rule.text


def _chunk_embedding_text(chunk: StatuteChunk) -> str:
    """Build the text string embedded for a statute chunk, always including citation."""
    prefix = f"{chunk.citation} {chunk.subsection}".strip()
    return f"{prefix}: {chunk.content}"


def load_pack_into_db(
    pack: Pack,
    embedder: Embedder,
    database_url: str | None = None,
) -> LoadPackSummary:
    """Embed all rules and statute chunks in ``pack`` and upsert them idempotently."""
    pack_id = pack.config.id
    pack_version = pack.version_tag()

    rule_rows: list[tuple[str, Rule]] = []
    for code, rules in sorted(pack.rules.items()):
        for rule in rules:
            if rule.is_inactive:
                continue
            rule_rows.append((code, rule))

    rule_vectors = (
        embedder.embed([_rule_embedding_text(rule) for _, rule in rule_rows])
        if rule_rows
        else []
    )

    all_chunks: list[StatuteChunk] = []
    for statute_ref in sorted(pack.statutes):
        all_chunks.extend(chunk_statute(pack.statutes[statute_ref]))

    chunk_vectors = (
        embedder.embed([_chunk_embedding_text(chunk) for chunk in all_chunks])
        if all_chunks
        else []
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
                cur.execute(
                    """
                    INSERT INTO rules (
                        id, pack_id, jurisdiction_code, text, citation,
                        clause_types, statute_refs, applies_to, embedding, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, NOW())
                    ON CONFLICT (id) DO UPDATE SET
                        pack_id = EXCLUDED.pack_id,
                        jurisdiction_code = EXCLUDED.jurisdiction_code,
                        text = EXCLUDED.text,
                        citation = EXCLUDED.citation,
                        clause_types = EXCLUDED.clause_types,
                        statute_refs = EXCLUDED.statute_refs,
                        applies_to = EXCLUDED.applies_to,
                        embedding = EXCLUDED.embedding,
                        updated_at = NOW()
                    """,
                    (
                        rule.id,
                        pack_id,
                        code,
                        rule.text,
                        rule.citation,
                        rule.clause_types,
                        rule.statute_refs,
                        rule.applies_to,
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

    return LoadPackSummary(
        pack_id=pack_id,
        pack_version=pack_version,
        jurisdictions=len(pack.config.jurisdictions),
        rules=len(rule_rows),
        statute_chunks=len(all_chunks),
        programs=program_count,
    )
