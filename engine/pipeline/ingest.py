"""Step 1 (Ingest): validate and extract text from PDF, DOCX, or plain text bytes.

Detects file format strictly from content magic bytes rather than filename.
Rejects files over 25 MB, scanned/image PDFs without extractable text, and
unsupported binary formats. Never silently truncates long documents: a document
over the page or length limit is refused with a clear message.
"""

from __future__ import annotations

import io
import re
import zipfile

import docx
import pypdf

from engine.pipeline.errors import IngestError
from engine.pipeline.models import Document

MAX_FILE_BYTES = 25 * 1024 * 1024
# Hard limits on how much work one upload can cause (audit finding 1).
# A long residential lease is 30 to 60 pages. These caps leave generous headroom
# and bound the number of Extract model calls at MAX_DOCUMENT_CHARS / section size.
MAX_PDF_PAGES = 100
MAX_DOCUMENT_CHARS = 300_000
# A .docx is a zip. Its declared uncompressed size is checked before it is opened,
# so a small file that inflates to tens of megabytes is refused without unpacking it.
MAX_DOCX_UNCOMPRESSED_BYTES = 30 * 1024 * 1024
MAX_DOCX_MEMBERS = 2_000
MIN_PDF_TEXT_CHARS = 50
MIN_DOCX_TEXT_CHARS = 20
MIN_PLAIN_TEXT_CHARS = 20
DEFAULT_SECTION_CHARS = 12_000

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


def _check_length(text: str) -> None:
    """Refuse a document longer than the cap with a clear message. Never cut it silently."""
    if len(text) > MAX_DOCUMENT_CHARS:
        raise IngestError(
            "This document is too long to check in one go. The limit is about "
            f"{MAX_PDF_PAGES} pages. Please upload the lease on its own, without "
            "attachments or appendices.",
            code="DOCUMENT_TOO_LONG",
        )


def _check_docx_archive(file_bytes: bytes) -> None:
    """Refuse a .docx whose declared contents are too large, before unpacking anything."""
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as archive:
            members = archive.infolist()
    except zipfile.BadZipFile as exc:
        raise IngestError(
            "This Word (.docx) file could not be read. Please upload a valid document.",
            code="UNREADABLE_DOCX",
        ) from exc
    total = sum(member.file_size for member in members)
    if len(members) > MAX_DOCX_MEMBERS or total > MAX_DOCX_UNCOMPRESSED_BYTES:
        raise IngestError(
            "This Word (.docx) file is too large to check. Please upload the lease on "
            "its own, without embedded images or attachments.",
            code="ARCHIVE_TOO_LARGE",
        )


def _ingest_pdf(file_bytes: bytes) -> Document:
    """Extract text from a PDF byte stream using pypdf."""
    try:
        reader = pypdf.PdfReader(io.BytesIO(file_bytes))
        page_count = max(len(reader.pages), 1)
    except Exception as exc:
        raise IngestError(
            "This PDF file could not be read. Please check that it is not damaged or encrypted.",
            code="UNREADABLE_PDF",
        ) from exc

    if page_count > MAX_PDF_PAGES:
        raise IngestError(
            f"This PDF has {page_count} pages. The limit is {MAX_PDF_PAGES}. Please upload "
            "the lease on its own, without attachments or appendices.",
            code="DOCUMENT_TOO_LONG",
        )

    try:
        page_texts = [(page.extract_text() or "") for page in reader.pages]
    except Exception as exc:
        raise IngestError(
            "This PDF file could not be read. Please check that it is not damaged or encrypted.",
            code="UNREADABLE_PDF",
        ) from exc

    text = _normalise_paragraphs("\n\n".join(page_texts))
    _check_length(text)
    if len(text) < MIN_PDF_TEXT_CHARS:
        raise IngestError(
            "This looks like a scan: almost no readable text was found in the PDF. "
            "Text recognition is not enabled yet — please upload a text-based PDF, "
            "Word (.docx), or plain text file.",
            code="SCANNED_PDF",
        )

    return Document(
        text=text,
        pages=page_count,
        method="pdf_text",
        quality_score=_estimate_quality(text, page_count),
        char_count=len(text),
        sections=_split_sections(text),
    )


def _ingest_docx(file_bytes: bytes) -> Document:
    """Extract paragraph and table text from a Word .docx file."""
    _check_docx_archive(file_bytes)
    try:
        word_doc = docx.Document(io.BytesIO(file_bytes))
    except Exception as exc:
        raise IngestError(
            "This Word (.docx) file could not be read. Please upload a valid document.",
            code="UNREADABLE_DOCX",
        ) from exc

    parts: list[str] = []
    for para in word_doc.paragraphs:
        if para.text.strip():
            parts.append(para.text)
    for table in word_doc.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                parts.append(" | ".join(cells))

    text = _normalise_paragraphs("\n\n".join(parts))
    _check_length(text)
    if len(text) < MIN_DOCX_TEXT_CHARS:
        raise IngestError(
            "This Word document does not contain enough readable text to analyse.",
            code="EMPTY_DOCUMENT",
        )

    pages = max(1, (len(text) + 2999) // 3000)
    return Document(
        text=text,
        pages=pages,
        method="docx",
        quality_score=_estimate_quality(text, pages),
        char_count=len(text),
        sections=_split_sections(text),
    )


def _ingest_plain_text(file_bytes: bytes) -> Document:
    """Validate and decode UTF-8 plain text bytes, rejecting binary payloads."""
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
    _check_length(text)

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
        sections=_split_sections(text),
    )


def ingest(file_bytes: bytes) -> Document:
    """Detect file type from content bytes and return a normalised Document."""
    if not file_bytes:
        raise IngestError("The uploaded file is empty.", code="EMPTY_FILE")
    if len(file_bytes) > MAX_FILE_BYTES:
        raise IngestError(
            "File is too large. Maximum supported file size is 25 MB.",
            code="FILE_TOO_LARGE",
        )

    if file_bytes.startswith(_PDF_MAGIC):
        return _ingest_pdf(file_bytes)
    if _is_docx_zip(file_bytes):
        return _ingest_docx(file_bytes)
    return _ingest_plain_text(file_bytes)
