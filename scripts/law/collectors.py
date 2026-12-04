"""Reusable official-law collectors: single page, full chapter, and official PDF.

Every collector fetches through :class:`PoliteHttpClient` and writes standard Markdown
statute files with YAML front matter (``citation``, ``source_url``, ``date_fetched``,
``sha256``, ``collected_by``, and optional ``effective`` for multi-version sections).
"""

from __future__ import annotations

import io
import re
import shutil
import subprocess
import tempfile
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from pypdf import PdfReader

from scripts.law.http import PoliteHttpClient, html_to_text, write_statute_file

_EFFECTIVE_RE = re.compile(
    r"(\(?\b(?:effective|eff\.?|operative|sunset|until|beginning|on\s+and\s+after)\b[^.\n]{3,90}\)?)",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class CollectedSection:
    """Metadata for one saved statute Markdown file."""

    section: str
    version: int | None
    effective: str | None
    path: Path
    citation: str
    source_url: str


def extract_effective_wording(heading_line: str) -> str | None:
    """Extract effective/operative date wording from a section heading, if present."""
    match = _EFFECTIVE_RE.search(heading_line)
    if not match:
        return None
    return " ".join(match.group(1).strip().strip("()[]").split())


def split_sections_by_regex(
    text: str,
    section_regex: str | re.Pattern[str],
) -> list[tuple[str, str, str | None]]:
    """Split chapter text into ``(section_num, section_body, effective_wording)`` tuples.

    ``section_regex`` must have a capturing group ``(1)`` for the section number
    (for example ``r"(?m)^Sec\\.\\s+(\\d+\\.\\d+[A-Za-z]?)\\."``).
    """
    pattern = (
        re.compile(section_regex, re.MULTILINE)
        if isinstance(section_regex, str)
        else section_regex
    )
    matches = list(pattern.finditer(text))
    if not matches:
        return []

    sections: list[tuple[str, str, str | None]] = []
    for idx, match in enumerate(matches):
        if match.lastindex and match.lastindex >= 1:
            sec_num = match.group(1).strip()
        else:
            sec_num = match.group(0).strip()
        start = match.start()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(text)
        body = text[start:end].strip()
        first_line = body.splitlines()[0] if body else ""
        # Check first two lines in case heading wraps to next line
        heading_block = " ".join(body.splitlines()[:2]) if body else first_line
        effective = extract_effective_wording(heading_block)
        if body:
            sections.append((sec_num, body, effective))
    return sections


def _safe_slug(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "-", value).strip("-")


def _save_split_sections(
    sections: list[tuple[str, str, str | None]],
    *,
    out_dir: Path,
    source_url: str,
    citation_prefix: str,
    slug_prefix: str,
    collected_by: str,
    date_fetched: date | None = None,
) -> list[CollectedSection]:
    """Save split sections, keeping every duplicate section with a ``-versionN`` suffix."""
    counts = Counter(sec_num for sec_num, _body, _eff in sections)
    seen_versions: dict[str, int] = {}
    saved: list[CollectedSection] = []

    for sec_num, body, effective in sections:
        total_for_sec = counts[sec_num]
        version_num: int | None = None
        slug_base = f"{slug_prefix}{_safe_slug(sec_num)}"
        if total_for_sec > 1:
            version_num = seen_versions.get(sec_num, 0) + 1
            seen_versions[sec_num] = version_num
            filename = f"{slug_base}-version{version_num}.md"
        else:
            filename = f"{slug_base}.md"

        citation = f"{citation_prefix.strip()} {sec_num}".strip() if citation_prefix else sec_num
        out_path = write_statute_file(
            out_dir / filename,
            citation=citation,
            source_url=source_url,
            text=body,
            collected_by=collected_by,
            date_fetched=date_fetched,
            effective=effective,
        )
        saved.append(
            CollectedSection(
                section=sec_num,
                version=version_num,
                effective=effective,
                path=out_path,
                citation=citation,
                source_url=source_url,
            )
        )
    return saved


def collect_page(
    *,
    url: str,
    out_path: Path,
    citation: str,
    collected_by: str,
    http: PoliteHttpClient,
    start_regex: str | None = None,
    end_regex: str | None = None,
    date_fetched: date | None = None,
) -> CollectedSection:
    """Collect a single official page (1 URL = 1 statute section) into ``out_path``."""
    fetched = http.get(url)
    text = html_to_text(fetched.text)
    if start_regex:
        m_start = re.search(start_regex, text, re.MULTILINE)
        if m_start:
            text = text[m_start.start() :]
    if end_regex:
        m_end = re.search(end_regex, text, re.MULTILINE)
        if m_end and m_end.start() > 0:
            text = text[: m_end.start()]
    text = text.strip()
    if not text:
        raise ValueError(f"No text extracted from {url}")

    heading_block = " ".join(text.splitlines()[:2])
    effective = extract_effective_wording(heading_block)
    saved_path = write_statute_file(
        out_path,
        citation=citation,
        source_url=fetched.final_url,
        text=text,
        collected_by=collected_by,
        date_fetched=date_fetched,
        effective=effective,
    )
    return CollectedSection(
        section=citation,
        version=None,
        effective=effective,
        path=saved_path,
        citation=citation,
        source_url=fetched.final_url,
    )


def collect_chapter(
    *,
    url: str,
    out_dir: Path,
    section_regex: str,
    citation_prefix: str,
    slug_prefix: str,
    collected_by: str,
    http: PoliteHttpClient,
    date_fetched: date | None = None,
) -> list[CollectedSection]:
    """Collect one official chapter URL and split into one file per section.

    When the same section number appears more than once (for example, a current
    version and a future-effective version), every version is saved with a
    ``-versionN`` suffix and its effective wording is recorded in front matter.
    """
    fetched = http.get(url)
    text = html_to_text(fetched.text)
    sections = split_sections_by_regex(text, section_regex)
    if not sections:
        raise ValueError(f"No sections matched regex {section_regex!r} in {url}")
    return _save_split_sections(
        sections,
        out_dir=out_dir,
        source_url=fetched.final_url,
        citation_prefix=citation_prefix,
        slug_prefix=slug_prefix,
        collected_by=collected_by,
        date_fetched=date_fetched,
    )


def extract_pdf_text(
    pdf_bytes: bytes,
    *,
    pdftotext_bin: str | None = None,
    allow_pypdf_fallback: bool = True,
) -> str:
    """Extract plain text from PDF bytes using ``pdftotext`` (with optional ``pypdf`` fallback)."""
    resolved_bin = pdftotext_bin if pdftotext_bin is not None else shutil.which("pdftotext")
    if resolved_bin:
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=True) as tmp:
            tmp.write(pdf_bytes)
            tmp.flush()
            proc = subprocess.run(
                [resolved_bin, "-layout", tmp.name, "-"],
                capture_output=True,
                check=False,
                timeout=60,
            )
            if proc.returncode != 0:
                stderr = proc.stderr.decode("utf-8", errors="replace").strip()
                raise RuntimeError(f"pdftotext exited with code {proc.returncode}: {stderr}")
            return proc.stdout.decode("utf-8", errors="replace").strip()

    if not allow_pypdf_fallback:
        raise FileNotFoundError("pdftotext binary not found on PATH")

    reader = PdfReader(io.BytesIO(pdf_bytes))
    return "\n".join((page.extract_text() or "") for page in reader.pages).strip()


def collect_pdf(
    *,
    url: str,
    out_dir: Path,
    section_regex: str,
    citation_prefix: str,
    slug_prefix: str,
    collected_by: str,
    http: PoliteHttpClient,
    pdf_extractor: Callable[[bytes], str] | None = None,
    pdftotext_bin: str | None = None,
    date_fetched: date | None = None,
) -> list[CollectedSection]:
    """Download an official chapter PDF politely, extract text via pdftotext, and split sections."""
    fetched = http.get(url, accept="application/pdf,*/*;q=0.1")
    if pdf_extractor is not None:
        raw_text = pdf_extractor(fetched.content)
    else:
        raw_text = extract_pdf_text(fetched.content, pdftotext_bin=pdftotext_bin)
    sections = split_sections_by_regex(raw_text, section_regex)
    if not sections:
        raise ValueError(f"No sections matched regex {section_regex!r} in PDF {url}")
    return _save_split_sections(
        sections,
        out_dir=out_dir,
        source_url=fetched.final_url,
        citation_prefix=citation_prefix,
        slug_prefix=slug_prefix,
        collected_by=collected_by,
        date_fetched=date_fetched,
    )
