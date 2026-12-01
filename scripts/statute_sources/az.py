"""Official Arizona State Legislature statute collector (www.azleg.gov)."""

from __future__ import annotations

import re

from scripts.statute_sources.base import MissingCitation, StatuteTarget
from scripts.statute_sources.html_source import (
    OfficialHtmlStatuteSource,
    expand_section_list,
    is_non_statutory,
)

AZ_BASE = "https://www.azleg.gov/ars"
_AZ_RE = re.compile(r"^(?:A\.R\.S\.|Ariz\.\s*Rev\.\s*Stat\.)\s*\u00a7+\s*(.+)$", re.IGNORECASE)
_AZ_SEC_RE = re.compile(r"^(\d+)-(\d+)(?:\.(\d+))?$")


class ArizonaStatuteSource(OfficialHtmlStatuteSource):
    """Fetches Arizona Revised Statutes sections from www.azleg.gov."""

    jurisdiction_code = "AZ"
    source_name = "Arizona State Legislature (www.azleg.gov)"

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
            match = _AZ_RE.match(part)
            if not match:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id, citation=part, reason="Unsupported Arizona citation"
                    )
                )
                continue
            for token in expand_section_list(match.group(1)):
                sm = _AZ_SEC_RE.match(token)
                if not sm:
                    missing.append(
                        MissingCitation(
                            rule_id=rule_id,
                            citation=f"Ariz. Rev. Stat. \u00a7 {token}",
                            reason="Could not parse ARS section number",
                        )
                    )
                    continue
                title, sec_main, sec_dec = sm.groups()
                sec_padded = sec_main.zfill(5)
                if sec_dec:
                    url = f"{AZ_BASE}/{title}/{sec_padded}-{sec_dec.zfill(2)}.htm"
                else:
                    url = f"{AZ_BASE}/{title}/{sec_padded}.htm"
                full_sec = f"{title}-{sec_main}" + (f".{sec_dec}" if sec_dec else "")
                ref = f"AZ/ars-{full_sec}"
                if ref in seen:
                    continue
                seen.add(ref)
                targets.append(
                    StatuteTarget(
                        statute_ref=ref,
                        citation=f"Ariz. Rev. Stat. \u00a7 {full_sec}",
                        source_url=url,
                    )
                )
        return targets, missing
