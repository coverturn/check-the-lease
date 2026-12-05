"""Official Minnesota Office of the Revisor of Statutes collector (www.revisor.mn.gov)."""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
)

MN_BASE = "https://www.revisor.mn.gov/statutes/cite/"
_MN_RE = re.compile(r"^Minn\.\s*Stat\.\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_MN_SEC_RE = re.compile(r"^(\d+[A-Za-z]?\.\d+[A-Za-z]?)$")


class MinnesotaStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Minnesota Statutes sections from www.revisor.mn.gov."""

    jurisdiction_code = "MN"
    source_name = "Minnesota Revisor of Statutes (www.revisor.mn.gov)"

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
            match = _MN_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id, citation=part, reason="Unsupported Minnesota citation"
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                sm = _MN_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Minn. Stat. \u00a7 {token}",
                            reason="Could not parse Minnesota section number",
                        )
                    )
                    continue
                sec = sm.group(1)
                ref = f"MN/stat-{sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Minn. Stat. \u00a7 {sec}",
                        source_url=f"{MN_BASE}{sec}",
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.split("stat-", 1)[1]
        idx = page_text.find(f"{sec} ")
        if idx == -1:
            idx = page_text.find(sec)
        body = page_text[idx:].strip() if idx != -1 else page_text
        for stop in ("\nHistory:", "\nOfficial Publication of the State of Minnesota"):
            s_idx = body.find(stop)
            if s_idx > 200:
                body = body[:s_idx].strip()
        return body if len(body) >= 25 else page_text
