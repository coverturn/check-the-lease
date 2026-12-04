"""Official North Dakota Legislative Council PDF statute collector (ndlegis.gov)."""

from __future__ import annotations

import io
import re
from datetime import UTC, datetime
from pathlib import Path

import httpx
from pypdf import PdfReader

from scripts.statute_sources.base import (
    USER_AGENT,
    FetchedStatute,
    MissingCitation,
    RobotsGuard,
    StatuteSource,
    StatuteTarget,
)
from scripts.statute_sources.html_source import (
    expand_section_list,
    is_non_statutory,
    slice_section_from_text,
)

ND_BASE = "https://ndlegis.gov/cencode"
_ND_RE = re.compile(r"^N\.D\.\s*Cent\.\s*Code\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_ND_SEC_RE = re.compile(r"^(\d+)-(\d+)-(\d+(?:\.\d+)?)$")


class NorthDakotaStatuteSource(StatuteSource):
    """Fetches North Dakota Century Code chapter PDFs from ndlegis.gov."""

    jurisdiction_code = "ND"
    source_name = "North Dakota Legislative Council (ndlegis.gov)"

    def __init__(self) -> None:
        self._cache_dir: Path | None = None
        self._pdf_text_cache: dict[str, str] = {}

    def parse_rule_citation(
        self, rule_id: str, citation: str | None
    ) -> tuple[list[StatuteTarget], list[MissingCitation]]:
        if not citation or not citation.strip():
            return [], [
                MissingCitation(rule_id=rule_id, citation="", reason="Rule has no citation")
            ]
        if is_non_statutory(citation):
            return [], [
                MissingCitation(
                    rule_id=rule_id, citation=citation, reason="Non-statutory citation"
                )
            ]

        targets: list[StatuteTarget] = []
        missing: list[MissingCitation] = []
        seen: set[str] = set()

        for part in [p.strip() for p in citation.split(";") if p.strip()]:
            match = _ND_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id, citation=part, reason="Unsupported ND citation"
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                sm = _ND_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"N.D. Cent. Code \u00a7 {token}",
                            reason="Could not parse ND section number",
                        )
                    )
                    continue
                title, chap, sec_num = sm.groups()
                full_sec = f"{title}-{chap}-{sec_num}"
                ref = f"ND/ndcc-{full_sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                url = f"{ND_BASE}/t{title.zfill(2)}c{chap.zfill(2)}.pdf#{full_sec}"
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"N.D. Cent. Code \u00a7 {full_sec}",
                        source_url=url,
                    )
                )
        return targets, missing

    def _fetch_chapter_text(
        self, pdf_url: str, client: httpx.Client, robots: RobotsGuard
    ) -> tuple[str | None, str | None]:
        if pdf_url in self._pdf_text_cache:
            return self._pdf_text_cache[pdf_url], None

        cache_file: Path | None = None
        if self._cache_dir is not None:
            slug = re.sub(r"[^A-Za-z0-9._-]+", "_", pdf_url.rsplit("/", 1)[-1])
            cache_file = self._cache_dir / f"nd_{slug}.txt"
            if cache_file.is_file():
                cached = cache_file.read_text(encoding="utf-8")
                self._pdf_text_cache[pdf_url] = cached
                return cached, None

        allowed, reason = robots.check(pdf_url, client)
        if not allowed:
            return None, reason or "Disallowed by robots.txt"

        try:
            resp = client.get(
                pdf_url, headers={"User-Agent": USER_AGENT, "Accept": "application/pdf"}
            )
            if resp.status_code != 200:
                return None, f"HTTP {resp.status_code} on ndlegis.gov"
            reader = PdfReader(io.BytesIO(resp.content))
            text = "\n".join((page.extract_text() or "") for page in reader.pages).strip()
            if len(text) < 50:
                return None, "Empty PDF text extracted from ndlegis.gov"
            self._pdf_text_cache[pdf_url] = text
            if cache_file is not None:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text(text, encoding="utf-8")
            return text, None
        except Exception as exc:
            return None, f"PDF fetch/parse failed: {type(exc).__name__}"

    def fetch_statute(
        self,
        target: StatuteTarget,
        client: httpx.Client,
        robots: RobotsGuard,
    ) -> tuple[FetchedStatute | None, str | None]:
        pdf_url = target.source_url.split("#", 1)[0]
        full_text, err = self._fetch_chapter_text(pdf_url, client, robots)
        if err is not None or full_text is None:
            return None, err

        sec = target.statute_ref.split("ndcc-", 1)[1]
        start_re = re.compile(rf"(?:^|\n)\s*{re.escape(sec)}\.\s+")
        next_re = re.compile(r"\n\s*\d+-\d+-\d+(?:\.\d+)?\.\s+")
        section_text = slice_section_from_text(full_text, start_re, next_re)
        if not section_text:
            return None, f"Could not locate section {sec} in {pdf_url}"
        return (
            FetchedStatute(
                statute_ref=target.statute_ref,
                citation=target.citation,
                source_url=target.source_url,
                date_fetched=datetime.now(UTC).date(),
                text=section_text,
            ),
            None,
        )
