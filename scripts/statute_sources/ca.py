"""Official California Legislature statute collector (leginfo.legislature.ca.gov)."""

from __future__ import annotations

import re
from datetime import UTC, datetime

import httpx
from bs4 import BeautifulSoup

from scripts.statute_sources.base import (
    FetchedStatute,
    MissingCitation,
    RobotsGuard,
    StatuteSource,
    StatuteTarget,
)

CA_BASE_URL = "https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml"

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


def _extract_california_section_text(html: str) -> str | None:
    """Extract verbatim statute section text from official leginfo HTML."""
    soup = BeautifulSoup(html, "html.parser")
    container = (
        soup.find(id="codeLawSectionNoHead")
        or soup.find(id="single_law_section")
        or soup.find(id="manylawsections")
    )
    if container is None:
        return None

    blocks: list[str] = []
    for node in container.find_all(["h6", "p", "div"], recursive=True):
        # Avoid duplicating text from wrapper divs that contain child paragraphs.
        if node.name == "div" and node.find(["p", "h6", "div"]):
            continue
        text = " ".join(node.get_text(" ", strip=True).split())
        if not text:
            continue
        if text in blocks:
            continue
        blocks.append(text)

    if not blocks:
        fallback = " ".join(container.get_text("\n", strip=True).split())
        return fallback or None

    body = "\n\n".join(blocks).strip()
    lower = body.lower()
    if "the requested section was not found" in lower or "section not found" in lower:
        return None
    if len(body) < 30:
        return None
    return body


class CaliforniaStatuteSource(StatuteSource):
    """Fetches California statutes solely from leginfo.legislature.ca.gov."""

    jurisdiction_code = "CA"

    def parse_rule_citation(
        self, rule_id: str, citation: str | None
    ) -> tuple[list[StatuteTarget], list[MissingCitation]]:
        """Parse Cal. Civ. Code and Cal. Civ. Proc. Code citations into official URLs."""
        if not citation or not citation.strip():
            return [], [
                MissingCitation(
                    rule_id=rule_id, citation="", reason="Rule has no citation"
                )
            ]

        targets: list[StatuteTarget] = []
        missing: list[MissingCitation] = []
        seen_refs: set[str] = set()

        for part in [p.strip() for p in citation.split(";") if p.strip()]:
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
                url = f"{CA_BASE_URL}?lawCode={law_code}&sectionNum={section_num}."
                targets.append(
                    StatuteTarget(
                        statute_ref=statute_ref,
                        citation=f"{canonical_code} \u00a7 {section_num}",
                        source_url=url,
                    )
                )

        return targets, missing

    def fetch_statute(
        self,
        target: StatuteTarget,
        client: httpx.Client,
        robots: RobotsGuard,
    ) -> tuple[FetchedStatute | None, str | None]:
        """Fetch one California statute section from leginfo.legislature.ca.gov."""
        if not target.source_url.startswith("https://leginfo.legislature.ca.gov/"):
            return None, "Refused non-official URL"

        allowed, refusal_reason = robots.check(target.source_url, client)
        if not allowed:
            return None, refusal_reason or "Blocked by robots.txt on leginfo.legislature.ca.gov"

        try:
            response = client.get(target.source_url)
        except httpx.HTTPError as exc:
            return None, f"HTTP request failed: {type(exc).__name__}"

        if response.status_code != 200:
            return None, f"Official site returned HTTP {response.status_code}"

        text = _extract_california_section_text(response.text)
        if text is None:
            return None, "Statute section text not found on official page"

        today = datetime.now(UTC).date()
        return (
            FetchedStatute(
                statute_ref=target.statute_ref,
                citation=target.citation,
                source_url=target.source_url,
                date_fetched=today,
                text=text,
            ),
            None,
        )
