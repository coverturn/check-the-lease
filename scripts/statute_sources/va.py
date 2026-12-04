"""Official Virginia General Assembly statute collector (law.lis.virginia.gov)."""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
)

VA_BASE = "https://law.lis.virginia.gov/vacode"
_VA_RE = re.compile(r"^Va\.\s*Code(?:\s*Ann\.)?\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_VA_SEC_RE = re.compile(r"^(?:(\d+(?:\.\d+)?)-)?(\d+(?:\.\d+)?)$")


class VirginiaStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Virginia Code sections from law.lis.virginia.gov."""

    jurisdiction_code = "VA"
    source_name = "Virginia Legislative Information System (law.lis.virginia.gov)"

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
        last_title = "55.1"

        for part in [p.strip() for p in citation.split(";") if p.strip()]:
            match = _VA_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id, citation=part, reason="Unsupported Virginia citation"
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                sm = _VA_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Va. Code \u00a7 {token}",
                            reason="Could not parse Virginia section number",
                        )
                    )
                    continue
                title = sm.group(1) or last_title
                last_title = title
                sec_num = sm.group(2)
                full_sec = f"{title}-{sec_num}"
                ref = f"VA/code-{full_sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Va. Code \u00a7 {full_sec}",
                        source_url=f"{VA_BASE}/title{title}/chapter12/section{full_sec}/",
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.split("code-", 1)[1]
        idx = page_text.find(f"\u00a7 {sec}")
        if idx == -1:
            idx = page_text.find(sec)
        body = page_text[idx:].strip() if idx != -1 else page_text
        for stop in ("The chapters of the acts of assembly", "Virginia Law Library"):
            s_idx = body.find(stop)
            if s_idx > 100:
                body = body[:s_idx].strip()
        return body if len(body) >= 25 else page_text
