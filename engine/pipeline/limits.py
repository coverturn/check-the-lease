"""Configured work-bounding limits for document ingestion and extraction (audit finding 1).

Every cap has an explicit engineering rationale so a single upload can never
trigger unbounded CPU, memory, or paid LLM calls. Over-limit documents are
refused with a clear user-facing error, never silently truncated.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

# 25 MB upload ceiling: matches the HTTP layer and leaves room for large leases.
MAX_FILE_BYTES = 25 * 1024 * 1024

# 30 MB declared uncompressed ceiling for .docx ZIP entries: refuses zip bombs
# before unpacking any member into memory.
MAX_DOCX_UNCOMPRESSED_BYTES = 30 * 1024 * 1024

# 2,000 ZIP archive entries: prevents archive-entry amplification attacks.
MAX_DOCX_MEMBERS = 2_000

# 100 PDF pages: typical residential leases are 10 to 60 pages; 100 leaves
# generous headroom while refusing whole-book or attachment dumps.
MAX_PDF_PAGES = 100

# 300,000 characters (~100 pages at ~3,000 chars/page): caps total document text.
MAX_DOCUMENT_CHARS = 300_000

# 12,000 characters per section (~3,000 tokens): keeps each Extract call focused.
DEFAULT_SECTION_CHARS = 12_000

# 25 sections (= 300,000 / 12,000): hard ceiling on Extract model calls per scan.
MAX_SECTIONS = 25

# 60 extracted clauses: typical residential leases yield 8 to 25 clauses; 60
# caps Analyse and Self-check model calls per scan without truncating normal leases.
MAX_CLAUSES = 60

# 15 seconds wall-clock limit for parsing an untrusted PDF or DOCX in a subprocess.
PARSE_TIMEOUT_SECONDS = 15.0

# 512 MiB address-space limit applied to the parser subprocess on Linux/Cloud Run.
PARSE_MEMORY_LIMIT_BYTES = 512 * 1024 * 1024


@dataclass(frozen=True)
class DocumentLimits:
    """Active ingestion and extraction caps loaded from environment or defaults."""

    max_file_bytes: int = MAX_FILE_BYTES
    max_docx_uncompressed_bytes: int = MAX_DOCX_UNCOMPRESSED_BYTES
    max_docx_members: int = MAX_DOCX_MEMBERS
    max_pdf_pages: int = MAX_PDF_PAGES
    max_document_chars: int = MAX_DOCUMENT_CHARS
    section_chars: int = DEFAULT_SECTION_CHARS
    max_sections: int = MAX_SECTIONS
    max_clauses: int = MAX_CLAUSES
    parse_timeout_seconds: float = PARSE_TIMEOUT_SECONDS
    parse_memory_limit_bytes: int = PARSE_MEMORY_LIMIT_BYTES


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
        return value if value > 0 else default
    except ValueError:
        return default


def _env_float(name: str, default: float) -> float:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        value = float(raw)
        return value if value > 0 else default
    except ValueError:
        return default


def get_document_limits() -> DocumentLimits:
    """Return active DocumentLimits, honoring optional environment overrides."""
    return DocumentLimits(
        max_file_bytes=_env_int("CTL_MAX_FILE_BYTES", MAX_FILE_BYTES),
        max_docx_uncompressed_bytes=_env_int(
            "CTL_MAX_DOCX_UNCOMPRESSED_BYTES", MAX_DOCX_UNCOMPRESSED_BYTES
        ),
        max_docx_members=_env_int("CTL_MAX_DOCX_MEMBERS", MAX_DOCX_MEMBERS),
        max_pdf_pages=_env_int("CTL_MAX_PDF_PAGES", MAX_PDF_PAGES),
        max_document_chars=_env_int("CTL_MAX_DOCUMENT_CHARS", MAX_DOCUMENT_CHARS),
        section_chars=_env_int("CTL_SECTION_CHARS", DEFAULT_SECTION_CHARS),
        max_sections=_env_int("CTL_MAX_SECTIONS", MAX_SECTIONS),
        max_clauses=_env_int("CTL_MAX_CLAUSES", MAX_CLAUSES),
        parse_timeout_seconds=_env_float("CTL_PARSE_TIMEOUT_SECONDS", PARSE_TIMEOUT_SECONDS),
        parse_memory_limit_bytes=_env_int(
            "CTL_PARSE_MEMORY_LIMIT_BYTES", PARSE_MEMORY_LIMIT_BYTES
        ),
    )
