"""Official Vermont General Assembly statute collector (legislature.vermont.gov)."""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
)

VT_BASE = "https://legislature.vermont.gov/statutes/section"
_VT_RE = re.compile(
    r"^(?:(\d+)\s+V\.S\.A\.|Vt\.\s*Stat\.\s*tit\.\s*(\d+),?)\s*\u00a7+\s*(.+)$",
    re.IGNORECASE,
)
_VT_SEC_RE = re.compile(r"^(\d+[A-Za-z]?)$")


class VermontStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Vermont Statutes Annotated sections from legislature.vermont.gov."""

    jurisdiction_code = "VT"
    source_name = "Vermont General Assembly (legislature.vermont.gov)"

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
            match = _VT_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id, citation=part, reason="Unsupported Vermont citation"
                    )
                )
                continue
            title = (match.group(1) or match.group(2) or "9").zfill(2)
            for token in expand_section_list(match.group(3)):
                sm = _VT_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Vt. Stat. tit. {int(title)}, \u00a7 {token}",
                            reason="Could not parse Vermont section number",
                        )
                    )
                    continue
                sec = sm.group(1)
                sec_padded = sec.zfill(5)
                ref = f"VT/vsa-{int(title)}-{sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Vt. Stat. tit. {int(title)}, \u00a7 {sec}",
                        source_url=f"{VT_BASE}/{title}/137/{sec_padded}",
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.rsplit("-", 1)[1]
        idx = page_text.find(f"\u00a7 {sec}.")
        if idx == -1:
            idx = page_text.find(sec)
        body = page_text[idx:].strip() if idx != -1 else page_text
        for stop in ("\n(Added ", "\nHistory", "\nVermont General Assembly"):
            s_idx = body.find(stop)
            if s_idx > 200:
                body = body[:s_idx].strip()
        return body if len(body) >= 25 else page_text
