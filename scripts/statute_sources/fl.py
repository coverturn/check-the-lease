"""Official Florida Legislature statute collector (flsenate.gov / leg.state.fl.us).

Fetches official Florida Statutes sections directly from the Florida Senate
official portal ``https://www.flsenate.gov/Laws/Statutes/2025/`` (falling back
to ``https://www.leg.state.fl.us/statutes/`` if needed).
"""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
)

FL_BASE = "https://www.flsenate.gov/Laws/Statutes/2025"
_FL_RE = re.compile(r"^Fla\.\s*Stat\.\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_FL_SEC_RE = re.compile(r"^(\d+)\.(\d+[A-Za-z]?)$")


class FloridaStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Florida Statutes sections from flsenate.gov."""

    jurisdiction_code = "FL"
    source_name = "Florida Legislature (flsenate.gov)"
    allowed_hosts = {"flsenate.gov", "leg.state.fl.us"}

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
            match = _FL_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id,
                        citation=part,
                        reason="Unsupported Florida citation format",
                    )
                )
                continue
            for sec in expand_section_list(match.group(1)):
                sec_match = _FL_SEC_RE.match(sec)
                if not sec_match:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Fla. Stat. \u00a7 {sec}",
                            reason="Could not parse Florida section number",
                        )
                    )
                    continue
                chap = sec_match.group(1).zfill(4)
                sub = sec_match.group(2)
                ref = f"FL/stat-{sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Fla. Stat. \u00a7 {sec}",
                        source_url=f"{FL_BASE}/{chap}.{sub}",
                    )
                )
        return targets, missing

    def extract_target_text(self, target: StatuteTarget, page_text: str) -> str | None:
        sec = target.statute_ref.split("stat-", 1)[1]
        idx = page_text.find(sec)
        if idx == -1:
            return page_text
        # Slice from the statute heading onward and trim trailing site boilerplate if present.
        body = page_text[max(0, idx - 40) :].strip()
        for marker in ("History.—", "History.-"):
            h_idx = body.find(marker)
            if h_idx != -1:
                end_nl = body.find("\n", h_idx)
                body = body[: end_nl if end_nl != -1 else h_idx + 400].strip()
                break
        return body if len(body) >= 25 else page_text
