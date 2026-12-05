"""Official Maryland General Assembly statute collector (mgaleg.maryland.gov)."""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
)

MD_BASE = "https://mgaleg.maryland.gov/mgawebsite/Laws/StatuteText"
_MD_RE = re.compile(r"^Md\.\s*Code,?\s*Real\s*Prop\.?\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_MD_SEC_RE = re.compile(r"^(\d+-\d+(?:\.\d+)?)$")


class MarylandStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Maryland Real Property Code sections from mgaleg.maryland.gov."""

    jurisdiction_code = "MD"
    source_name = "Maryland General Assembly (mgaleg.maryland.gov)"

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
            match = _MD_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id, citation=part, reason="Unsupported Maryland citation"
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                sm = _MD_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Md. Code, Real Prop. \u00a7 {token}",
                            reason="Could not parse Maryland section number",
                        )
                    )
                    continue
                sec = sm.group(1)
                ref = f"MD/rp-{sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Md. Code, Real Prop. \u00a7 {sec}",
                        source_url=f"{MD_BASE}?article=grp&section={sec}&enactments=false",
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.split("rp-", 1)[1]
        idx = page_text.find(f"\u00a7{sec}")
        if idx == -1:
            idx = page_text.find(f"\u00a7 {sec}")
        if idx == -1:
            idx = page_text.find(sec)
        body = page_text[idx:].strip() if idx != -1 else page_text
        for stop in ("\nPrevious\nNext", "\nMaryland General Assembly"):
            s_idx = body.find(stop)
            if s_idx > 200:
                body = body[:s_idx].strip()
        return body if len(body) >= 25 else page_text
