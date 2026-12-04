"""Official Council of the District of Columbia Code collector (code.dccouncil.gov)."""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
)

DC_BASE = "https://code.dccouncil.gov/us/dc/council/code/sections"
_DC_RE = re.compile(r"^D\.C\.\s*Code\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_DC_SEC_RE = re.compile(r"^(\d+-\d+(?:\.\d+)?)$")


class DistrictOfColumbiaStatuteSource(OfficialHtmlStatuteSource):
    """Fetches District of Columbia Official Code sections from code.dccouncil.gov."""

    jurisdiction_code = "DC"
    source_name = "Council of the District of Columbia (code.dccouncil.gov)"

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
            match = _DC_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id,
                        citation=part,
                        reason="Non-code or municipal regulation citation (D.C. Mun. Regs.)",
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                sm = _DC_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"D.C. Code \u00a7 {token}",
                            reason="Could not parse D.C. Code section number",
                        )
                    )
                    continue
                sec = sm.group(1)
                ref = f"DC/code-{sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"D.C. Code \u00a7 {sec}",
                        source_url=f"{DC_BASE}/{sec}",
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.split("code-", 1)[1]
        idx = page_text.find(f"\u00a7 {sec}")
        if idx == -1:
            idx = page_text.find(sec)
        body = page_text[idx:].strip() if idx != -1 else page_text
        for stop in ("\nPrior Codifications", "\nSection References", "\nEmergency Legislation"):
            s_idx = body.find(stop)
            if s_idx > 200:
                body = body[:s_idx].strip()
        return body if len(body) >= 25 else page_text
