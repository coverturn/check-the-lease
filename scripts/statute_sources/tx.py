"""Official Texas Legislature statute collector (statutes.capitol.texas.gov).

Fetches official chapter HTML files (e.g. ``Docs/PR/htm/PR.92.htm``) once per
chapter and extracts each cited section verbatim.
"""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
    slice_section_from_text,
)

TX_PROP_BASE = "https://statutes.capitol.texas.gov/Docs/PR/htm"
_TX_PROP_RE = re.compile(r"^Tex\.\s*Prop\.\s*Code\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_TX_SEC_RE = re.compile(r"^(\d+)\.(\d+[A-Za-z]?)$")


class TexasStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Texas Property Code sections from statutes.capitol.texas.gov."""

    jurisdiction_code = "TX"
    source_name = "Texas Legislature (statutes.capitol.texas.gov)"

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
            match = _TX_PROP_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id,
                        citation=part,
                        reason="Unsupported Texas citation format",
                    )
                )
                continue
            for sec in expand_section_list(match.group(1)):
                sec_match = _TX_SEC_RE.match(sec)
                if not sec_match:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Tex. Prop. Code \u00a7 {sec}",
                            reason="Could not parse Texas section number",
                        )
                    )
                    continue
                chapter = sec_match.group(1)
                ref = f"TX/prop-{sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Tex. Prop. Code \u00a7 {sec}",
                        source_url=f"{TX_PROP_BASE}/PR.{chapter}.htm#{sec}",
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.split("prop-", 1)[1]
        start_re = re.compile(
            rf"(?:^|\n)\s*Sec\.\s+{re.escape(sec)}\.\s+",
            re.IGNORECASE,
        )
        next_re = re.compile(r"\n\s*Sec\.\s+\d+\.\d+[A-Za-z]?\.\s+", re.IGNORECASE)
        return slice_section_from_text(page_text, start_re, next_re)
