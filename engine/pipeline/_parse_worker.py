"""Isolated subprocess worker for parsing untrusted PDF and DOCX bytes.

Invoked via ``python -m engine.pipeline._parse_worker <pdf|docx>`` with raw file
bytes on stdin. Enforces CPU and (on Linux) address-space resource limits so a
hostile or malformed document cannot hang or OOM the main API server process.
"""

from __future__ import annotations

import io
import json
import sys
import zipfile

import docx
import pypdf

from engine.pipeline.limits import get_document_limits


def _apply_resource_limits(memory_bytes: int, timeout_seconds: float) -> None:
    """Apply OS resource limits inside the isolated parser child process."""
    try:
        import resource

        cpu_cap = max(2, int(timeout_seconds) + 2)
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_cap, cpu_cap))
        # On Linux (Cloud Run / Docker), cap virtual address space strictly.
        # macOS maps large shared dyld caches where low RLIMIT_AS breaks Python startup.
        if sys.platform.startswith("linux") and hasattr(resource, "RLIMIT_AS"):
            resource.setrlimit(resource.RLIMIT_AS, (memory_bytes, memory_bytes))
    except Exception:
        # Never crash if the host OS restricts rlimit adjustments.
        pass


def _parse_pdf(file_bytes: bytes, max_pages: int) -> dict[str, object]:
    """Extract raw page text from PDF bytes after checking the page limit."""
    try:
        reader = pypdf.PdfReader(io.BytesIO(file_bytes))
        page_count = max(len(reader.pages), 1)
    except Exception:
        return {
            "ok": False,
            "code": "UNREADABLE_PDF",
            "message": (
                "This PDF file could not be read. Please check that it is not damaged or encrypted."
            ),
        }

    if page_count > max_pages:
        return {
            "ok": False,
            "code": "DOCUMENT_TOO_LONG",
            "message": (
                f"This PDF has {page_count} pages. The limit is {max_pages}. Please upload "
                "the lease on its own, without attachments or appendices."
            ),
        }

    try:
        page_texts = [(page.extract_text() or "") for page in reader.pages]
    except Exception:
        return {
            "ok": False,
            "code": "UNREADABLE_PDF",
            "message": (
                "This PDF file could not be read. Please check that it is not damaged or encrypted."
            ),
        }

    return {"ok": True, "text": "\n\n".join(page_texts), "pages": page_count}


def _parse_docx(
    file_bytes: bytes,
    max_members: int,
    max_uncompressed_bytes: int,
    max_pages: int,
) -> dict[str, object]:
    """Extract paragraph and table text from DOCX bytes after archive and page checks."""
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as archive:
            members = archive.infolist()
            doc_xml = (
                archive.read("word/document.xml")
                if "word/document.xml" in archive.namelist()
                else b""
            )
    except zipfile.BadZipFile:
        return {
            "ok": False,
            "code": "UNREADABLE_DOCX",
            "message": (
                "This Word (.docx) file could not be read. Please upload a valid document."
            ),
        }

    total = sum(member.file_size for member in members)
    if len(members) > max_members or total > max_uncompressed_bytes:
        return {
            "ok": False,
            "code": "ARCHIVE_TOO_LARGE",
            "message": (
                "This Word (.docx) file is too large to check. Please upload the lease on "
                "its own, without embedded images or attachments."
            ),
        }

    explicit_breaks = (
        doc_xml.count(b'w:type="page"')
        + doc_xml.count(b"w:type='page'")
        + doc_xml.count(b"lastRenderedPageBreak")
    )
    explicit_pages = explicit_breaks + 1
    if explicit_pages > max_pages:
        return {
            "ok": False,
            "code": "DOCUMENT_TOO_LONG",
            "message": (
                f"This Word (.docx) file has {explicit_pages} pages. The limit is {max_pages}. "
                "Please upload the lease on its own, without attachments or appendices."
            ),
        }

    try:
        word_doc = docx.Document(io.BytesIO(file_bytes))
    except Exception:
        return {
            "ok": False,
            "code": "UNREADABLE_DOCX",
            "message": (
                "This Word (.docx) file could not be read. Please upload a valid document."
            ),
        }

    parts: list[str] = []
    for para in word_doc.paragraphs:
        if para.text.strip():
            parts.append(para.text)
    for table in word_doc.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                parts.append(" | ".join(cells))

    joined = "\n\n".join(parts)
    estimated_pages = max(1, (len(joined) + 2999) // 3000)
    page_count = max(explicit_pages, estimated_pages)
    if page_count > max_pages:
        return {
            "ok": False,
            "code": "DOCUMENT_TOO_LONG",
            "message": (
                f"This Word (.docx) file has about {page_count} pages. The limit is {max_pages}. "
                "Please upload the lease on its own, without attachments or appendices."
            ),
        }

    return {"ok": True, "text": joined, "pages": page_count}


def main() -> int:
    """Read file bytes from stdin, parse in isolation, and emit JSON on stdout."""
    if len(sys.argv) < 2 or sys.argv[1] not in {"pdf", "docx"}:
        sys.stdout.write(json.dumps({"ok": False, "code": "INVALID_MODE", "message": "Bad mode"}))
        return 2

    mode = sys.argv[1]
    limits = get_document_limits()
    _apply_resource_limits(limits.parse_memory_limit_bytes, limits.parse_timeout_seconds)

    file_bytes = sys.stdin.buffer.read(limits.max_file_bytes + 1)
    if len(file_bytes) > limits.max_file_bytes:
        sys.stdout.write(
            json.dumps(
                {
                    "ok": False,
                    "code": "FILE_TOO_LARGE",
                    "message": "File is too large. Maximum supported file size is 25 MB.",
                }
            )
        )
        return 0

    if mode == "pdf":
        result = _parse_pdf(file_bytes, limits.max_pdf_pages)
    else:
        result = _parse_docx(
            file_bytes,
            limits.max_docx_members,
            limits.max_docx_uncompressed_bytes,
            limits.max_pdf_pages,
        )

    sys.stdout.write(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
