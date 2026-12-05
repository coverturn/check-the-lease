"""Official Alaska State Legislature statute collector (www.akleg.gov)."""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
)

AK_BASE = "https://www.akleg.gov/basis/statutes.asp"
_AK_RE = re.compile(r"^Alaska\s*Stat\.\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_AK_SEC_RE = re.compile(r"^(\d+\.\d+\.\d+)$")


class AlaskaStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Alaska Statutes print views from www.akleg.gov."""

    jurisdiction_code = "AK"
    source_name = "Alaska State Legislature (www.akleg.gov)"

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
            match = _AK_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id, citation=part, reason="Unsupported Alaska citation"
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                sm = _AK_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Alaska Stat. \u00a7 {token}",
                            reason="Could not parse Alaska section number",
                        )
                    )
                    continue
                sec = sm.group(1)
                ref = f"AK/as-{sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Alaska Stat. \u00a7 {sec}",
                        source_url=f"{AK_BASE}?media=print&secStart={sec}&secEnd={sec}",
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.split("as-", 1)[1]
        idx = page_text.find(f"Sec. {sec}")
        if idx == -1:
            idx = page_text.find(sec)
        if idx == -1:
            return None
        body = page_text[idx:].strip()
        return body if len(body) >= 40 else None
