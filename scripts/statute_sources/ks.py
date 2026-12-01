"""Official Kansas Office of Revisor of Statutes collector (www.ksrevisor.org)."""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
)

KS_BASE = "https://www.ksrevisor.org/statutes/chapters"
_KS_RE = re.compile(r"^(?:K\.S\.A\.|Kan\.\s*Stat\.)\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_KS_SEC_RE = re.compile(r"^(\d+)-(\d{2})(\d{2})([A-Za-z]?)$")


class KansasStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Kansas Statutes Annotated sections from www.ksrevisor.org."""

    jurisdiction_code = "KS"
    source_name = "Kansas Office of Revisor of Statutes (www.ksrevisor.org)"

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
            match = _KS_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id, citation=part, reason="Unsupported Kansas citation"
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                sm = _KS_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Kan. Stat. \u00a7 {token}",
                            reason="Could not parse Kansas section number",
                        )
                    )
                    continue
                chap, art, sec, suffix = sm.groups()
                full_sec = f"{chap}-{art}{sec}{suffix}"
                url = (
                    f"{KS_BASE}/ch{chap}/"
                    f"{chap.zfill(3)}_{art.zfill(3)}_{sec.zfill(4)}{suffix}.html"
                )
                ref = f"KS/ksa-{full_sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Kan. Stat. \u00a7 {full_sec}",
                        source_url=url,
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.split("ksa-", 1)[1]
        idx = page_text.find(sec)
        body = page_text[idx:].strip() if idx != -1 else page_text
        for stop in ("\nHistory:", "\nKansas Office of Revisor"):
            s_idx = body.find(stop)
            if s_idx > 200:
                body = body[:s_idx].strip()
        return body if len(body) >= 25 else page_text
