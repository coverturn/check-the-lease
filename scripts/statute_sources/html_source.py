"""Reusable base classes for official state/territory HTML & chapter-page statute collectors.

Every subclass fetches strictly from official government legislature websites,
official bulk archives, or official state/territory code publishers — never from
commercial aggregators.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

import httpx

from scripts.statute_sources.base import (
    FetchedStatute,
    MissingCitation,
    RobotsGuard,
    StatuteSource,
    StatuteTarget,
)
from scripts.statute_sources.http_helpers import (
    DiskHttpCache,
    html_to_plain_text,
    polite_get,
)

NON_STATUTORY_RE = re.compile(
    r"\b(?:common\s+law|v\.\s+[A-Z]|case\s+law|judicial)\b",
    re.IGNORECASE,
)


def is_non_statutory(citation: str) -> bool:
    """Return True if a citation refers to common law or a judicial opinion."""
    return bool(NON_STATUTORY_RE.search(citation))


def expand_section_list(raw: str) -> list[str]:
    """Expand comma-separated section tokens (stripping trailing subsection parens).

    Handles forms like ``"92.008, 92.016, 92.056(b), 92.201"`` and preserves ranges
    like ``"1214 to 1219"`` by expanding numeric endpoints when small (<= 10).
    """
    sections: list[str] = []
    for piece in re.split(r"[,;]+", raw):
        token = piece.strip()
        if not token:
            continue
        # Handle "X to Y" or "X-Y" small integer ranges on trailing number
        range_match = re.match(
            r"^([A-Za-z0-9.\-]*?)(\d+)\s+to\s+(?:[A-Za-z0-9.\-]*?)(\d+)$",
            token,
            re.IGNORECASE,
        )
        if range_match:
            prefix, start_s, end_s = range_match.groups()
            start_n, end_n = int(start_s), int(end_s)
            if 0 <= end_n - start_n <= 12:
                for n in range(start_n, end_n + 1):
                    sections.append(f"{prefix}{n}")
                continue
        # Strip trailing subsection like (a), (b)(1), et seq.
        cleaned = re.sub(r"\s+et\s+seq\.?$", "", token, flags=re.IGNORECASE).strip()
        cleaned = re.sub(r"\([^)]*\).*$", "", cleaned).strip().rstrip(".")
        if cleaned:
            sections.append(cleaned)
    return sections


def slice_section_from_text(
    full_text: str,
    start_pattern: re.Pattern[str],
    next_section_pattern: re.Pattern[str],
    *,
    max_chars: int = 30_000,
) -> str | None:
    """Extract one statutory section from a full chapter plain-text page."""
    start_match = start_pattern.search(full_text)
    if start_match is None:
        return None
    tail = full_text[start_match.start() :]
    next_match = next_section_pattern.search(tail, pos=len(start_match.group(0)))
    if next_match is not None:
        section_text = tail[: next_match.start()].strip()
    else:
        section_text = tail[:max_chars].strip()
    return section_text if len(section_text) >= 25 else None


class OfficialHtmlStatuteSource(StatuteSource):
    """Base StatuteSource for official HTML section or chapter pages."""

    allowed_hosts: set[str] | None = None
    extra_headers: dict[str, str] | None = None

    def __init__(self) -> None:
        self._cache_dir: Path | None = None
        self._page_text_cache: dict[str, tuple[str, str]] = {}

    def _disk_cache(self) -> DiskHttpCache | None:
        return DiskHttpCache(self._cache_dir) if self._cache_dir is not None else None

    def fetch_page_text(
        self,
        url: str,
        client: httpx.Client,
        robots: RobotsGuard,
        *,
        transform: Callable[[str], str] | None = None,
    ) -> tuple[str | None, str, str | None]:
        """Fetch an official page once (cached in memory and on disk) and convert to text."""
        if url in self._page_text_cache:
            final_url, text = self._page_text_cache[url]
            return text, final_url, None

        raw_html, final_url, err = polite_get(
            url,
            client,
            robots,
            cache=self._disk_cache(),
            allowed_hosts=self.allowed_hosts,
            extra_headers=self.extra_headers,
        )
        if err is not None or raw_html is None:
            return None, final_url, err or "Empty response"

        text = transform(raw_html) if transform is not None else html_to_plain_text(raw_html)
        if len(text) < 25:
            return None, final_url, f"Extracted text too short ({len(text)} chars) from {final_url}"

        self._page_text_cache[url] = (final_url, text)
        return text, final_url, None

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        """Override to slice a single section out of a chapter-level page."""
        return page_text

    def fetch_statute(
        self,
        target: StatuteTarget,
        client: httpx.Client,
        robots: RobotsGuard,
    ) -> tuple[FetchedStatute | None, str | None]:
        """Fetch target URL (ignoring #fragment for HTTP), slice section if needed."""
        base_url = target.source_url.split("#", 1)[0]
        page_text, final_url, err = self.fetch_page_text(base_url, client, robots)
        if err is not None or page_text is None:
            return None, err

        section_text = self.extract_target_text(target, page_text)
        if not section_text or len(section_text) < 25:
            return None, f"Could not locate section text for {target.citation} at {final_url}"

        # Keep fragment if present on target.source_url for exact traceability
        if "#" in target.source_url and "#" not in final_url:
            final_url = f"{final_url}#{target.source_url.split('#', 1)[1]}"

        return (
            FetchedStatute(
                statute_ref=target.statute_ref,
                citation=target.citation,
                source_url=final_url,
                date_fetched=datetime.now(UTC).date(),
                text=section_text,
            ),
            None,
        )


class UnfetchableJurisdictionSource(StatuteSource):
    """Records official-source gaps honestly when no machine-readable official text is available."""

    def __init__(self, code: str, source_name: str, reason: str) -> None:
        self.jurisdiction_code = code
        self.source_name = source_name
        self._reason = reason

    def parse_rule_citation(
        self, rule_id: str, citation: str | None
    ) -> tuple[list[StatuteTarget], list[MissingCitation]]:
        cit = (citation or "").strip()
        if not cit:
            reason = "Rule has no citation"
        elif is_non_statutory(cit):
            reason = "Non-statutory citation (common law / case law)"
        else:
            reason = self._reason
        return [], [MissingCitation(rule_id=rule_id, citation=cit, reason=reason)]

    def fetch_statute(
        self,
        target: StatuteTarget,
        client: httpx.Client,
        robots: RobotsGuard,
    ) -> tuple[FetchedStatute | None, str | None]:
        return None, self._reason
