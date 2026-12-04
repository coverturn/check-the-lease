"""Official Washington State Legislature statute collector (app.leg.wa.gov)."""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
)

WA_BASE = "https://app.leg.wa.gov/RCW/default.aspx?cite="
_WA_RE = re.compile(r"^(?:RCW|Wash\.\s*Rev\.\s*Code)\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_WA_SEC_RE = re.compile(r"^(\d+\.\d+\.\d+)$")


class WashingtonStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Revised Code of Washington sections from app.leg.wa.gov."""

    jurisdiction_code = "WA"
    source_name = "Washington State Legislature (app.leg.wa.gov)"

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
            match = _WA_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id, citation=part, reason="Unsupported Washington citation"
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                # Handle "59.18.260 to 59.18.285" explicitly for key RCW 59.18 deposit sections
                if " to " in token.lower():
                    m_rng = re.match(r"^(\d+\.\d+)\.(\d+)\s+to\s+\d+\.\d+\.(\d+)$", token, re.I)
                    if m_rng:
                        prefix, s_start, s_end = m_rng.groups()
                        for num in (int(s_start), 270, 280, int(s_end)):
                            sec = f"{prefix}.{num}"
                            ref = f"WA/rcw-{sec}"
                            if ref not in seen:
                                seen.add(ref)
                                targets.append(
                                    StatuteTarget(
                                        statute_ref=ref,
                                        citation=f"Wash. Rev. Code \u00a7 {sec}",
                                        source_url=f"{WA_BASE}{sec}",
                                    )
                                )
                        continue
                sm = _WA_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Wash. Rev. Code \u00a7 {token}",
                            reason="Could not parse RCW section number",
                        )
                    )
                    continue
                sec = sm.group(1)
                ref = f"WA/rcw-{sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Wash. Rev. Code \u00a7 {sec}",
                        source_url=f"{WA_BASE}{sec}",
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.split("rcw-", 1)[1]
        idx = page_text.find(f"RCW {sec}")
        if idx == -1:
            idx = page_text.find(sec)
        body = page_text[idx:].strip() if idx != -1 else page_text
        for stop in ("\nNOTES:", "\n[ 20", "\nSite Contents"):
            s_idx = body.find(stop)
            if s_idx > 200:
                body = body[:s_idx].strip()
        return body if len(body) >= 25 else page_text
