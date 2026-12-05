"""Official Texas Legislative Council statute collector (tcss.legis.texas.gov).

Uses the official Texas Legislative Council static statute server
``https://tcss.legis.texas.gov/resources/PR/htm/PR.{chapter}.htm`` backing
``https://statutes.capitol.texas.gov/``.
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

TX_PROP_BASE = "https://tcss.legis.texas.gov/resources/PR/htm"
_TX_PROP_RE = re.compile(r"^Tex\.\s*Prop\.\s*Code\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_TX_SEC_RE = re.compile(r"^(\d+)\.(\d+[A-Za-z]?)$")


class TexasStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Texas Property Code chapters from tcss.legis.texas.gov."""

    jurisdiction_code = "TX"
    source_name = "Texas Legislative Council (tcss.legis.texas.gov)"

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
                        rule_id=rule_id, citation=part, reason="Unsupported Texas citation"
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                sm = _TX_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Tex. Prop. Code \u00a7 {token}",
                            reason="Could not parse Texas section number",
                        )
                    )
                    continue
                chapter = sm.group(1)
                ref = f"TX/prop-{token}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Tex. Prop. Code \u00a7 {token}",
                        source_url=f"{TX_PROP_BASE}/PR.{chapter}.htm#{token}",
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
