"""Split official statute text into subsection-level chunks for embedding."""

from __future__ import annotations

import re
from datetime import date

from pydantic import BaseModel, Field

from engine.packs.schema import StatuteDocument

# Matches top-level subsection markers at the start of a line, e.g. "(a) ..." or "(1) ...".
_LETTER_SUBSECTION = re.compile(r"(?m)^\(([a-z])\)\s+")
_NUMBER_SUBSECTION = re.compile(r"(?m)^\((\d+)\)\s+")


class StatuteChunk(BaseModel):
    """A single subsection chunk of a statute ready for embedding and storage."""

    id: str = Field(min_length=1)
    statute_ref: str = Field(min_length=1)
    jurisdiction_code: str = Field(min_length=1)
    citation: str = Field(min_length=1)
    subsection: str = ""
    chunk_index: int = Field(ge=0)
    content: str = Field(min_length=1)
    source_url: str = Field(min_length=1)
    date_fetched: date


def _split_long_block(text: str, max_chars: int) -> list[str]:
    """Split a long subsection on paragraph boundaries without dropping text."""
    cleaned = text.strip()
    if len(cleaned) <= max_chars:
        return [cleaned] if cleaned else []

    paragraphs = [p.strip() for p in re.split(r"\n{2,}", cleaned) if p.strip()]
    parts: list[str] = []
    current: list[str] = []
    current_len = 0

    for para in paragraphs:
        if len(para) > max_chars:
            if current:
                parts.append("\n\n".join(current))
                current = []
                current_len = 0
            for start in range(0, len(para), max_chars):
                piece = para[start : start + max_chars].strip()
                if piece:
                    parts.append(piece)
            continue

        added = len(para) + (2 if current else 0)
        if current and current_len + added > max_chars:
            parts.append("\n\n".join(current))
            current = [para]
            current_len = len(para)
        else:
            current.append(para)
            current_len += added

    if current:
        parts.append("\n\n".join(current))
    return parts


def _split_by_subsections(text: str) -> list[tuple[str, str]]:
    """Split statute text into (subsection_label, block_text) pairs."""
    matches = list(_LETTER_SUBSECTION.finditer(text))
    if not matches:
        matches = list(_NUMBER_SUBSECTION.finditer(text))
    if not matches:
        return [("", text.strip())] if text.strip() else []

    blocks: list[tuple[str, str]] = []
    preamble = text[: matches[0].start()].strip()
    if preamble:
        blocks.append(("preamble", preamble))

    for idx, match in enumerate(matches):
        start = match.start()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(text)
        label = f"({match.group(1)})"
        body = text[start:end].strip()
        if body:
            blocks.append((label, body))
    return blocks


def chunk_statute(
    statute: StatuteDocument,
    *,
    max_chunk_chars: int = 1600,
) -> list[StatuteChunk]:
    """Split a StatuteDocument by subsection, keeping the citation on every chunk."""
    raw_blocks = _split_by_subsections(statute.text)
    chunks: list[StatuteChunk] = []
    chunk_index = 0

    for subsection, block_text in raw_blocks:
        for piece in _split_long_block(block_text, max_chunk_chars):
            chunks.append(
                StatuteChunk(
                    id=f"{statute.statute_ref}#{chunk_index:03d}",
                    statute_ref=statute.statute_ref,
                    jurisdiction_code=statute.jurisdiction_code,
                    citation=statute.citation,
                    subsection=subsection,
                    chunk_index=chunk_index,
                    content=piece,
                    source_url=statute.source_url,
                    date_fetched=statute.date_fetched,
                )
            )
            chunk_index += 1

    return chunks
