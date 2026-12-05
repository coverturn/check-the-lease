"""Official California Legislature statute collector via pubinfo bulk downloads.

Uses the public archives hosted by the California Office of Legislative Counsel
at ``https://downloads.leginfo.legislature.ca.gov/`` and reads only the ZIP
central directory, ``LAW_SECTION_TBL.dat``, and the specific ``.lob`` files
needed for the cited sections via HTTP Range requests.
"""

from __future__ import annotations

import io
import re
import xml.etree.ElementTree as ET
import zipfile
from datetime import UTC, datetime

import httpx

from scripts.statute_sources.base import (
    FetchedStatute,
    MissingCitation,
    RobotsGuard,
    StatuteSource,
    StatuteTarget,
)

CA_DOWNLOADS_INDEX = "https://downloads.leginfo.legislature.ca.gov/"
CA_DEFAULT_ARCHIVE_URL = "https://downloads.leginfo.legislature.ca.gov/pubinfo_2025.zip"

_CODE_PATTERNS: list[tuple[re.Pattern[str], str, str, str]] = [
    (
        re.compile(r"^Cal\.\s*Civ\.\s*Proc\.\s*Code\s*\u00a7+\s*(.+)$", re.IGNORECASE),
        "CCP",
        "ccp",
        "Cal. Civ. Proc. Code",
    ),
    (
        re.compile(r"^Cal\.\s*Civ\.\s*Code\s*\u00a7+\s*(.+)$", re.IGNORECASE),
        "CIV",
        "civ",
        "Cal. Civ. Code",
    ),
]

_SECTION_NUM_RE = re.compile(r"^(\d+(?:\.\d+)?)")
_PUBINFO_YEAR_RE = re.compile(r'href="(pubinfo_(\d{4})\.zip)"')


class HttpRangeFile(io.RawIOBase):
    """Seekable read-only file backed by HTTP Range requests so only needed ZIP parts download."""

    def __init__(self, url: str, client: httpx.Client) -> None:
        self.url = url
        self.client = client
        head = client.head(url)
        head.raise_for_status()
        content_length = head.headers.get("content-length")
        if not content_length:
            raise ValueError(f"Server did not provide Content-Length for {url}")
        self.size = int(content_length)
        self._pos = 0
        self.bytes_fetched = 0

    def seekable(self) -> bool:
        return True

    def readable(self) -> bool:
        return True

    def tell(self) -> int:
        return self._pos

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        if whence == io.SEEK_SET:
            new_pos = offset
        elif whence == io.SEEK_CUR:
            new_pos = self._pos + offset
        elif whence == io.SEEK_END:
            new_pos = self.size + offset
        else:
            raise ValueError(f"Unsupported whence: {whence}")
        self._pos = max(0, min(self.size, new_pos))
        return self._pos

    def read(self, size: int = -1) -> bytes:
        if size == 0 or self._pos >= self.size:
            return b""
        end = self.size - 1 if size < 0 else min(self.size - 1, self._pos + size - 1)
        response = self.client.get(self.url, headers={"Range": f"bytes={self._pos}-{end}"})
        response.raise_for_status()
        data = response.content
        self._pos += len(data)
        self.bytes_fetched += len(data)
        return data


def _strip_backticks(value: str) -> str:
    """Remove optional MySQL LOAD DATA backtick quoting."""
    trimmed = value.strip()
    if len(trimmed) >= 2 and trimmed.startswith("`") and trimmed.endswith("`"):
        return trimmed[1:-1]
    return trimmed


def parse_law_section_table(raw_bytes: bytes) -> dict[tuple[str, str], tuple[str, str]]:
    """Parse LAW_SECTION_TBL.dat into {(law_code, section_num): (effective_date, lob_file)}.

    Keeps only active rows (``active_flg == 'Y'``) and prefers the latest
    ``effective_date`` when multiple active versions exist for one section.
    """
    best: dict[tuple[str, str], tuple[str, str]] = {}
    text = raw_bytes.decode("utf-8", errors="replace")
    for line in text.splitlines():
        if not line:
            continue
        cols = line.split("\t")
        if len(cols) < 16:
            continue
        law_code = _strip_backticks(cols[1]).upper()
        section_num = _strip_backticks(cols[2]).rstrip(".").strip()
        effective_date = _strip_backticks(cols[6])
        lob_file = _strip_backticks(cols[14])
        active_flg = _strip_backticks(cols[15]).upper()

        if active_flg != "Y" or not law_code or not section_num or not lob_file:
            continue
        key = (law_code, section_num)
        prev = best.get(key)
        if prev is None or effective_date >= prev[0]:
            best[key] = (effective_date, lob_file)
    return best


def extract_statute_xml_text(raw_xml: bytes) -> str | None:
    """Extract verbatim paragraph/subsection text from a California pubinfo .lob XML file."""
    decoded = raw_xml.decode("utf-8", errors="replace").strip()
    if not decoded:
        return None
    try:
        root = ET.fromstring(decoded)
    except ET.ParseError:
        cleaned = re.sub(r"<[^>]+>", " ", decoded)
        cleaned = re.sub(r"[ \t]+", " ", cleaned).strip()
        return cleaned if len(cleaned) >= 20 else None

    paragraphs: list[str] = []
    for elem in root.iter():
        tag = elem.tag.split("}", 1)[-1].lower()
        if tag in {"p", "content", "section", "subdivision"}:
            # Skip wrapper tags that contain nested paragraphs so text is not duplicated.
            has_child_p = any(
                child.tag.split("}", 1)[-1].lower() in {"p", "subdivision"}
                for child in elem
            )
            if has_child_p:
                continue
            piece = " ".join("".join(elem.itertext()).split())
            if piece and (not paragraphs or paragraphs[-1] != piece):
                paragraphs.append(piece)

    if not paragraphs:
        fallback = " ".join("".join(root.itertext()).split())
        return fallback if len(fallback) >= 20 else None

    body = "\n\n".join(paragraphs).strip()
    return body if len(body) >= 20 else None


def resolve_latest_pubinfo_url(client: httpx.Client) -> str:
    """Discover the newest official pubinfo_YYYY.zip archive URL from the index page."""
    try:
        response = client.get(CA_DOWNLOADS_INDEX)
        if response.status_code == 200:
            matches = _PUBINFO_YEAR_RE.findall(response.text)
            if matches:
                newest_name = max(matches, key=lambda pair: int(pair[1]))[0]
                return f"{CA_DOWNLOADS_INDEX}{newest_name}"
    except httpx.HTTPError:
        pass
    return CA_DEFAULT_ARCHIVE_URL


class CaliforniaStatuteSource(StatuteSource):
    """Fetches California statutes from the official pubinfo bulk ZIP archive."""

    jurisdiction_code = "CA"
    source_name = "California Legislature bulk archive (downloads.leginfo.legislature.ca.gov)"

    def __init__(self, *, archive_url: str | None = None) -> None:
        self._explicit_archive_url = archive_url
        self._archive_url: str | None = None
        self._zip: zipfile.ZipFile | None = None
        self._index: dict[tuple[str, str], tuple[str, str]] | None = None
        self._load_error: str | None = None

    def parse_rule_citation(
        self, rule_id: str, citation: str | None
    ) -> tuple[list[StatuteTarget], list[MissingCitation]]:
        """Parse Cal. Civ. Code and Cal. Civ. Proc. Code citations into official targets."""
        if not citation or not citation.strip():
            return [], [
                MissingCitation(rule_id=rule_id, citation="", reason="Rule has no citation")
            ]

        targets: list[StatuteTarget] = []
        missing: list[MissingCitation] = []
        seen_refs: set[str] = set()

        for part in [p.strip() for p in citation.split(";") if p.strip()]:
            # Map well-known California bill citation AB 1482 (Tenant Protection Act)
            # to its codified rent-cap statute, Cal. Civ. Code § 1947.12.
            if re.match(r"^AB\s*1482\b", part, re.IGNORECASE):
                part = "Cal. Civ. Code \u00a7 1947.12"
            matched_code = None
            for pattern, law_code, slug_prefix, canonical_code in _CODE_PATTERNS:
                match = pattern.match(part)
                if match:
                    matched_code = (law_code, slug_prefix, canonical_code, match.group(1))
                    break

            if matched_code is None:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id,
                        citation=part,
                        reason="Not a California statutory code section citation",
                    )
                )
                continue

            law_code, slug_prefix, canonical_code, raw_sections = matched_code
            for raw_sec in [s.strip() for s in raw_sections.split(",") if s.strip()]:
                sec_match = _SECTION_NUM_RE.match(raw_sec)
                if not sec_match:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"{canonical_code} \u00a7 {raw_sec}",
                            reason="Could not parse section number",
                        )
                    )
                    continue

                section_num = sec_match.group(1)
                statute_ref = f"CA/{slug_prefix}-{section_num}"
                if statute_ref in seen_refs:
                    continue
                seen_refs.add(statute_ref)
                source_url = (
                    f"{self._explicit_archive_url or CA_DEFAULT_ARCHIVE_URL}"
                    f"#{law_code}/{section_num}"
                )
                targets.append(
                    StatuteTarget(
                        statute_ref=statute_ref,
                        citation=f"{canonical_code} \u00a7 {section_num}",
                        source_url=source_url,
                    )
                )

        return targets, missing

    def _ensure_archive_loaded(
        self, client: httpx.Client, robots: RobotsGuard
    ) -> tuple[zipfile.ZipFile | None, dict[tuple[str, str], tuple[str, str]] | None, str | None]:
        """Lazily open the official pubinfo ZIP via HTTP Range and index LAW_SECTION_TBL.dat."""
        if self._load_error is not None:
            return None, None, self._load_error
        if self._zip is not None and self._index is not None:
            return self._zip, self._index, None

        archive_url = self._explicit_archive_url or resolve_latest_pubinfo_url(client)
        if not archive_url.startswith(CA_DOWNLOADS_INDEX):
            self._load_error = "Refused non-official archive URL"
            return None, None, self._load_error

        allowed, refusal = robots.check(archive_url, client)
        if not allowed:
            self._load_error = refusal or "Blocked by robots.txt"
            return None, None, self._load_error

        try:
            range_file = HttpRangeFile(archive_url, client)
            zf = zipfile.ZipFile(range_file)
            table_bytes = zf.read("LAW_SECTION_TBL.dat")
        except (httpx.HTTPError, zipfile.BadZipFile, KeyError, ValueError) as exc:
            self._load_error = f"Could not read official pubinfo archive: {type(exc).__name__}"
            return None, None, self._load_error

        self._archive_url = archive_url
        self._zip = zf
        self._index = parse_law_section_table(table_bytes)
        return self._zip, self._index, None

    def fetch_statute(
        self,
        target: StatuteTarget,
        client: httpx.Client,
        robots: RobotsGuard,
    ) -> tuple[FetchedStatute | None, str | None]:
        """Read one California statute's .lob XML file from the official pubinfo ZIP."""
        zf, index, load_err = self._ensure_archive_loaded(client, robots)
        if load_err or zf is None or index is None:
            return None, load_err or "Official archive unavailable"

        slug = target.statute_ref.split("/", 1)[1]
        prefix, section_num = slug.split("-", 1)
        law_code = prefix.upper()

        entry = index.get((law_code, section_num))
        if entry is None:
            return None, f"Active section {law_code} {section_num} not found in LAW_SECTION_TBL.dat"

        _effective_date, lob_file = entry
        try:
            raw_xml = zf.read(lob_file)
        except (KeyError, httpx.HTTPError, zipfile.BadZipFile) as exc:
            return None, f"Could not extract {lob_file}: {type(exc).__name__}"

        text = extract_statute_xml_text(raw_xml)
        if text is None:
            return None, f"Could not parse statute text from {lob_file}"

        today = datetime.now(UTC).date()
        provenance_url = f"{self._archive_url or CA_DEFAULT_ARCHIVE_URL}#{lob_file}"
        return (
            FetchedStatute(
                statute_ref=target.statute_ref,
                citation=target.citation,
                source_url=provenance_url,
                date_fetched=today,
                text=text,
            ),
            None,
        )
