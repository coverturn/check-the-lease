"""Official South Carolina Legislature statute collector (www.scstatehouse.gov)."""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
    slice_section_from_text,
)

SC_BASE = "https://www.scstatehouse.gov/code"
_SC_RE = re.compile(r"^S\.C\.\s*Code(?:\s*Ann\.)?\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_SC_SEC_RE = re.compile(r"^(\d+)-(\d+)-(\d+)$")


class SouthCarolinaStatuteSource(OfficialHtmlStatuteSource):
    """Fetches South Carolina Code of Laws chapters from www.scstatehouse.gov."""

    jurisdiction_code = "SC"
    source_name = "South Carolina Legislature (www.scstatehouse.gov)"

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
            match = _SC_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id, citation=part, reason="Unsupported SC citation"
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                sm = _SC_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"S.C. Code \u00a7 {token}",
                            reason="Could not parse SC section number",
                        )
                    )
                    continue
                title, chap, sec_num = sm.groups()
                full_sec = f"{title}-{chap}-{sec_num}"
                ref = f"SC/code-{full_sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                url = f"{SC_BASE}/t{title.zfill(2)}c{chap.zfill(3)}.php#{full_sec}"
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"S.C. Code \u00a7 {full_sec}",
                        source_url=url,
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.split("code-", 1)[1]
        start_re = re.compile(rf"SECTION\s+{re.escape(sec)}\.", re.IGNORECASE)
        next_re = re.compile(r"\n\s*SECTION\s+\d+-\d+-\d+\.", re.IGNORECASE)
        return slice_section_from_text(page_text, start_re, next_re)
