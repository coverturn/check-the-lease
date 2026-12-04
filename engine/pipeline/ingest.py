"""Step 1 (Ingest): validate and extract text from PDF, DOCX, or plain text bytes.

Detects file format strictly from content magic bytes rather than filename.
Rejects files over 25 MB, scanned/image PDFs without extractable text, and
unsupported binary formats. Never silently truncates long documents: a document
over the page or length limit is refused with a clear message.
"""

from __future__ import annotations

import io
import json
import os
import re
import subprocess
import sys
import zipfile

from engine.pipeline.errors import IngestError
from engine.pipeline.limits import (
    DEFAULT_SECTION_CHARS,
    MAX_DOCUMENT_CHARS,
    MAX_DOCX_MEMBERS,
    MAX_DOCX_UNCOMPRESSED_BYTES,
    MAX_FILE_BYTES,
    MAX_PDF_PAGES,
    MAX_SECTIONS,
    PARSE_TIMEOUT_SECONDS,
    DocumentLimits,
    get_document_limits,
)
from engine.pipeline.models import Document

MIN_PDF_TEXT_CHARS = 50
MIN_DOCX_TEXT_CHARS = 20
MIN_PLAIN_TEXT_CHARS = 20

_PDF_MAGIC = b"%PDF"
_ZIP_MAGIC = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
_BINARY_SIGNATURES = (
    b"\x89PNG\r\n\x1a\n",
    b"\xff\xd8\xff",
    b"GIF87a",
    b"GIF89a",
    b"RIFF",
    b"\x7fELF",
    b"MZ",
    b"\x1f\x8b",
)


def _normalise_paragraphs(raw_text: str) -> str:
    """Clean control whitespace while preserving paragraph breaks and all content."""
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    joined = "\n".join(lines)
    return re.sub(r"\n{3,}", "\n\n", joined).strip()


def _split_sections(text: str, max_chars: int = DEFAULT_SECTION_CHARS) -> list[str]:
    """Split text into sections without dropping any characters."""
    if len(text) <= max_chars:
        return [text]

    paragraphs = text.split("\n\n")
    sections: list[str] = []
    current_parts: list[str] = []
    current_len = 0

    for paragraph in paragraphs:
        if len(paragraph) > max_chars:
            if current_parts:
                sections.append("\n\n".join(current_parts))
                current_parts = []
                current_len = 0
            for start in range(0, len(paragraph), max_chars):
                sections.append(paragraph[start : start + max_chars])
            continue

        added = len(paragraph) + (2 if current_parts else 0)
        if current_parts and current_len + added > max_chars:
            sections.append("\n\n".join(current_parts))
            current_parts = [paragraph]
            current_len = len(paragraph)
        else:
            current_parts.append(paragraph)
            current_len += added

    if current_parts:
        sections.append("\n\n".join(current_parts))
    return sections


def _estimate_quality(text: str, pages: int) -> float:
    """Compute a 0.0-1.0 heuristic quality score for extracted document text."""
    if not text:
        return 0.0
    printable = sum(1 for ch in text if ch.isprintable() or ch in "\n\t")
    printable_ratio = printable / len(text)
    chars_per_page = len(text) / max(pages, 1)
    density_factor = min(1.0, chars_per_page / 300.0)
    score = 0.5 * printable_ratio + 0.5 * density_factor
    return round(max(0.0, min(1.0, score)), 2)


def _is_docx_zip(file_bytes: bytes) -> bool:
    """Return True if file_bytes is a ZIP archive containing word/document.xml."""
    if not file_bytes.startswith(_ZIP_MAGIC):
        return False
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as archive:
            return "word/document.xml" in archive.namelist()
    except zipfile.BadZipFile:
        return False


def _check_length(text: str, limits: DocumentLimits | None = None) -> None:
    """Refuse a document longer than the cap with a clear message. Never cut it silently."""
    active = limits or get_document_limits()
    if len(text) > active.max_document_chars:
        raise IngestError(
            "This document is too long to check in one go. The limit is about "
            f"{active.max_pdf_pages} pages. Please upload the lease on its own, without "
            "attachments or appendices.",
            code="DOCUMENT_TOO_LONG",
        )


def _split_and_check_sections(text: str, limits: DocumentLimits | None = None) -> list[str]:
    """Split text into sections and refuse documents exceeding the configured section cap."""
    active = limits or get_document_limits()
    sections = _split_sections(text, max_chars=active.section_chars)
    if len(sections) > active.max_sections:
        raise IngestError(
            "This document has too many sections to check in one go. The limit is "
            f"{active.max_sections} sections. Please upload the lease on its own, without "
            "attachments or appendices.",
            code="DOCUMENT_TOO_LONG",
        )
    return sections


def _check_docx_archive(file_bytes: bytes, limits: DocumentLimits | None = None) -> None:
    """Refuse a .docx whose declared contents are too large, before unpacking anything."""
    active = limits or get_document_limits()
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as archive:
            members = archive.infolist()
    except zipfile.BadZipFile as exc:
        raise IngestError(
            "This Word (.docx) file could not be read. Please upload a valid document.",
            code="UNREADABLE_DOCX",
        ) from exc
    total = sum(member.file_size for member in members)
    if len(members) > active.max_docx_members or total > active.max_docx_uncompressed_bytes:
        raise IngestError(
            "This Word (.docx) file is too large to check. Please upload the lease on "
            "its own, without embedded images or attachments.",
            code="ARCHIVE_TOO_LARGE",
        )


def _run_parser_subprocess(
    mode: str,
    file_bytes: bytes,
    limits: DocumentLimits,
) -> tuple[str, int]:
    """Parse untrusted PDF/DOCX bytes in an isolated child process with timeout and rlimits."""
    child_env = dict(os.environ)
    child_env.update(
        {
            "CTL_MAX_FILE_BYTES": str(limits.max_file_bytes),
            "CTL_MAX_DOCX_UNCOMPRESSED_BYTES": str(limits.max_docx_uncompressed_bytes),
            "CTL_MAX_DOCX_MEMBERS": str(limits.max_docx_members),
            "CTL_MAX_PDF_PAGES": str(limits.max_pdf_pages),
            "CTL_PARSE_TIMEOUT_SECONDS": str(limits.parse_timeout_seconds),
            "CTL_PARSE_MEMORY_LIMIT_BYTES": str(limits.parse_memory_limit_bytes),
        }
    )
    try:
        completed = subprocess.run(
            [sys.executable, "-m", "engine.pipeline._parse_worker", mode],
            input=file_bytes,
            capture_output=True,
            timeout=limits.parse_timeout_seconds,
            env=child_env,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise IngestError(
            "This document took too long to read. Please check that the file is not damaged "
            "and try uploading a simpler copy.",
            code="PARSE_TIMEOUT",
        ) from exc

    if completed.returncode != 0:
        raise IngestError(
            "This document could not be read safely. Please upload a standard PDF, "
            "Word (.docx), or plain text file.",
            code="PARSE_FAILED",
        )

    try:
        payload = json.loads(completed.stdout.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise IngestError(
            "This document could not be read safely. Please upload a standard PDF, "
            "Word (.docx), or plain text file.",
            code="PARSE_FAILED",
        ) from exc

    if not payload.get("ok"):
        raise IngestError(
            str(payload.get("message") or "This document could not be read."),
            code=str(payload.get("code") or "PARSE_FAILED"),
        )

    return str(payload.get("text", "")), int(payload.get("pages", 0))


def _ingest_pdf(file_bytes: bytes, limits: DocumentLimits | None = None) -> Document:
    """Extract text from a PDF byte stream inside an isolated subprocess."""
    active = limits or get_document_limits()
    raw_text, page_count = _run_parser_subprocess("pdf", file_bytes, active)
    page_count = max(page_count, 1)

    text = _normalise_paragraphs(raw_text)
    _check_length(text, active)
    if len(text) < MIN_PDF_TEXT_CHARS:
        raise IngestError(
            "This looks like a scan: almost no readable text was found in the PDF. "
            "Text recognition is not enabled yet. Please upload a text-based PDF, "
            "Word (.docx), or plain text file.",
            code="SCANNED_PDF",
        )

    return Document(
        text=text,
        pages=page_count,
        method="pdf_text",
        quality_score=_estimate_quality(text, page_count),
        char_count=len(text),
        sections=_split_and_check_sections(text, active),
    )


def _ingest_docx(file_bytes: bytes, limits: DocumentLimits | None = None) -> Document:
    """Extract paragraph and table text from a Word .docx file inside an isolated subprocess."""
    active = limits or get_document_limits()
    # Fast pre-check before spawning so obvious zip bombs are rejected in <1 ms.
    _check_docx_archive(file_bytes, active)
    raw_text, parsed_pages = _run_parser_subprocess("docx", file_bytes, active)

    text = _normalise_paragraphs(raw_text)
    _check_length(text, active)
    if len(text) < MIN_DOCX_TEXT_CHARS:
        raise IngestError(
            "This Word document does not contain enough readable text to analyse.",
            code="EMPTY_DOCUMENT",
        )

    pages = max(1, parsed_pages, (len(text) + 2999) // 3000)
    if pages > active.max_pdf_pages:
        raise IngestError(
            f"This Word (.docx) file has about {pages} pages. The limit is "
            f"{active.max_pdf_pages}. Please upload the lease on its own, without "
            "attachments or appendices.",
            code="DOCUMENT_TOO_LONG",
        )
    return Document(
        text=text,
        pages=pages,
        method="docx",
        quality_score=_estimate_quality(text, pages),
        char_count=len(text),
        sections=_split_and_check_sections(text, active),
    )


def _ingest_plain_text(file_bytes: bytes, limits: DocumentLimits | None = None) -> Document:
    """Validate and decode UTF-8 plain text bytes, rejecting binary payloads."""
    active = limits or get_document_limits()
    if b"\x00" in file_bytes or file_bytes.startswith(_BINARY_SIGNATURES):
        raise IngestError(
            "Unsupported file type. Please upload a PDF, Word (.docx), or plain text file.",
            code="UNSUPPORTED_FILE_TYPE",
        )
    if file_bytes.startswith(_ZIP_MAGIC):
        raise IngestError(
            "Unsupported archive file. Please upload a PDF, Word (.docx), or plain text file.",
            code="UNSUPPORTED_FILE_TYPE",
        )

    try:
        decoded = file_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise IngestError(
            "Unsupported file type. Please upload a PDF, Word (.docx), or plain text file.",
            code="UNSUPPORTED_FILE_TYPE",
        ) from exc

    text = _normalise_paragraphs(decoded)
    if not text:
        raise IngestError("The uploaded file is empty.", code="EMPTY_FILE")
    _check_length(text, active)

    printable = sum(1 for ch in text if ch.isprintable() or ch in "\n\t")
    if (printable / len(text)) < 0.9:
        raise IngestError(
            "Unsupported file type. Please upload a PDF, Word (.docx), or plain text file.",
            code="UNSUPPORTED_FILE_TYPE",
        )

    if len(text) < MIN_PLAIN_TEXT_CHARS:
        raise IngestError(
            "This document is too short to analyse. Please upload the full document.",
            code="DOCUMENT_TOO_SHORT",
        )

    pages = max(1, (len(text) + 2999) // 3000)
    return Document(
        text=text,
        pages=pages,
        method="plain_text",
        quality_score=_estimate_quality(text, pages),
        char_count=len(text),
        sections=_split_and_check_sections(text, active),
    )


def prevalidate_upload(file_bytes: bytes, *, limits: DocumentLimits | None = None) -> None:
    """Reject empty, oversized, or unsupported file types strictly before parsing begins."""
    active = limits or get_document_limits()
    if not file_bytes:
        raise IngestError("The uploaded file is empty.", code="EMPTY_FILE")
    if len(file_bytes) > active.max_file_bytes:
        raise IngestError(
            "File is too large. Maximum supported file size is 25 MB.",
            code="FILE_TOO_LARGE",
        )
    if file_bytes.startswith(_PDF_MAGIC):
        return
    if file_bytes.startswith(_ZIP_MAGIC):
        if _is_docx_zip(file_bytes):
            return
        raise IngestError(
            "Unsupported archive file. Please upload a PDF, Word (.docx), or plain text file.",
            code="UNSUPPORTED_FILE_TYPE",
        )
    if b"\x00" in file_bytes or file_bytes.startswith(_BINARY_SIGNATURES):
        raise IngestError(
            "Unsupported file type. Please upload a PDF, Word (.docx), or plain text file.",
            code="UNSUPPORTED_FILE_TYPE",
        )
    try:
        file_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise IngestError(
            "Unsupported file type. Please upload a PDF, Word (.docx), or plain text file.",
            code="UNSUPPORTED_FILE_TYPE",
        ) from exc


def ingest(file_bytes: bytes, *, limits: DocumentLimits | None = None) -> Document:
    """Detect file type from content bytes and return a normalised Document."""
    active = limits or get_document_limits()
    prevalidate_upload(file_bytes, limits=active)

    if file_bytes.startswith(_PDF_MAGIC):
        return _ingest_pdf(file_bytes, active)
    if _is_docx_zip(file_bytes):
        return _ingest_docx(file_bytes, active)
    return _ingest_plain_text(file_bytes, active)


__all__ = [
    "DEFAULT_SECTION_CHARS",
    "MAX_DOCUMENT_CHARS",
    "MAX_DOCX_MEMBERS",
    "MAX_DOCX_UNCOMPRESSED_BYTES",
    "MAX_FILE_BYTES",
    "MAX_PDF_PAGES",
    "MAX_SECTIONS",
    "PARSE_TIMEOUT_SECONDS",
    "ingest",
    "prevalidate_upload",
]
