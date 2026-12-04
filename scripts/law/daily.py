"""Report-only daily statute source check runner built on :class:`PoliteHttpClient`.

Re-downloads each source in a pack through the shared polite HTTP helper, compares
fingerprints, and writes a short Markdown report (unchanged, changed with affected
rule IDs, unreachable).

Exit codes:
- ``0``: nothing changed and all sources were reachable
- ``1``: one or more sources changed (no unreachable sources)
- ``2``: one or more sources were unreachable

By default this command ONLY reports and never modifies pack files. Downgrading stays
in the existing Day-11 code path (:func:`engine.sources.check_sources`) and runs only
when ``--apply`` is explicitly passed.
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from pathlib import Path
from typing import Literal

import httpx
from pydantic import BaseModel, Field

from engine.packs import load_pack
from engine.sources.checker import _matches_stored_fingerprint, check_sources
from engine.sources.register import (
    build_source_register,
    fingerprint_text,
    load_source_register,
)
from engine.sources.schema import SourceEntry
from scripts.law.collectors import extract_pdf_text
from scripts.law.http import DEFAULT_TIMEOUT_SECONDS, PoliteFetchError, PoliteHttpClient

DailyItemStatus = Literal["unchanged", "changed", "unreachable"]


class DailySourceItem(BaseModel):
    """Result for one statutory source checked by ``python -m scripts.law daily``."""

    statute_ref: str
    jurisdiction_code: str
    citation: str
    source_url: str
    status: DailyItemStatus
    old_sha256: str | None = None
    new_sha256: str | None = None
    affected_rule_ids: list[str] = Field(default_factory=list)
    error: str | None = None


class DailyCheckReport(BaseModel):
    """Summary produced by ``python -m scripts.law daily``."""

    checked_at: str
    pack_path: str
    applied: bool = False
    total_sources: int = 0
    unchanged: int = 0
    changed: int = 0
    unreachable: int = 0
    downgraded_rules: list[str] = Field(default_factory=list)
    items: list[DailySourceItem] = Field(default_factory=list)

    @property
    def exit_code(self) -> int:
        """0 = nothing changed, 1 = changed, 2 = unreachable."""
        if self.unreachable > 0:
            return 2
        if self.changed > 0:
            return 1
        return 0


def format_daily_report_markdown(report: DailyCheckReport) -> str:
    """Format a concise Markdown report covering unchanged, changed, and unreachable sources."""
    mode = (
        "applied (day-11 downgrades executed)"
        if report.applied
        else "report-only (no files modified)"
    )
    lines = [
        "# Daily Law Source Check Report",
        "",
        f"- **Checked at:** {report.checked_at}",
        f"- **Pack:** `{report.pack_path}`",
        f"- **Mode:** {mode}",
        f"- **Exit status:** `{report.exit_code}`",
        "",
        "| Total | Unchanged | Changed | Unreachable | Downgraded rules |",
        "| ---: | ---: | ---: | ---: | ---: |",
        (
            f"| {report.total_sources} | {report.unchanged} | {report.changed} | "
            f"{report.unreachable} | {len(report.downgraded_rules)} |"
        ),
        "",
    ]

    changed_items = [item for item in report.items if item.status == "changed"]
    lines.append(f"## Changed ({len(changed_items)})")
    lines.append("")
    if not changed_items:
        lines.append("None.")
    else:
        for item in changed_items:
            old_short = (item.old_sha256 or "none")[:12]
            new_short = (item.new_sha256 or "none")[:12]
            rules_str = ", ".join(item.affected_rule_ids) if item.affected_rule_ids else "none"
            lines.append(
                f"- **{item.statute_ref}** ({item.citation}): "
                f"`{old_short}` -> `{new_short}` | "
                f"affected rules: `{rules_str}` | {item.source_url}"
            )
    lines.append("")

    unreachable_items = [item for item in report.items if item.status == "unreachable"]
    lines.append(f"## Unreachable ({len(unreachable_items)})")
    lines.append("")
    if not unreachable_items:
        lines.append("None.")
    else:
        for item in unreachable_items:
            lines.append(
                f"- **{item.statute_ref}** ({item.citation}): "
                f"{item.error or 'unreachable'} | {item.source_url}"
            )
    lines.append("")

    unchanged_items = [item for item in report.items if item.status == "unchanged"]
    lines.append(f"## Unchanged ({len(unchanged_items)})")
    lines.append("")
    if not unchanged_items:
        lines.append("None.")
    else:
        for item in unchanged_items:
            sha_short = (item.new_sha256 or item.old_sha256 or "none")[:12]
            lines.append(f"- `{item.statute_ref}` (`{sha_short}`)")
    lines.append("")

    if report.applied:
        lines.append("## Applied Downgrades")
        lines.append("")
        if report.downgraded_rules:
            for rule_id in report.downgraded_rules:
                lines.append(f"- `{rule_id}`")
        else:
            lines.append("None.")
        lines.append("")

    return "\n".join(lines)


def run_daily_check(
    pack_path: Path,
    *,
    report_path: Path | None = None,
    http: PoliteHttpClient | None = None,
    delay_seconds: float = 1.0,
    apply: bool = False,
    today: date | None = None,
) -> DailyCheckReport:
    """Re-download each source via :class:`PoliteHttpClient` and write a Markdown report.

    Never mutates pack files unless ``apply=True``, in which case downgrading delegates
    to the existing Day-11 :func:`engine.sources.check_sources` code path using the
    already-fetched responses.
    """
    pack = load_pack(pack_path)
    reg_file = pack_path / "sources.yaml"
    existing_reg = load_source_register(reg_file) if reg_file.is_file() else None
    register = build_source_register(pack, existing=existing_reg)

    checked_date = today or datetime.now(UTC).date()
    checked_at = datetime.now(UTC).isoformat()

    owns_http = http is None
    active_http = (
        http
        if http is not None
        else PoliteHttpClient(timeout=DEFAULT_TIMEOUT_SECONDS, delay_seconds=delay_seconds)
    )

    fetched_cache: dict[str, tuple[str | None, str | None]] = {}
    items: list[DailySourceItem] = []

    try:
        for ref in sorted(register.sources):
            entry = register.sources[ref]
            statute_doc = pack.statutes.get(ref)
            try:
                res = active_http.get(entry.source_url)
                if "pdf" in res.content_type.lower() or entry.source_url.lower().endswith(".pdf"):
                    raw_text = extract_pdf_text(res.content)
                else:
                    raw_text = res.text
                fetched_cache[ref] = (raw_text, None)
            except (PoliteFetchError, RuntimeError) as exc:
                err_msg = str(exc)
                fetched_cache[ref] = (None, err_msg)
                items.append(
                    DailySourceItem(
                        statute_ref=ref,
                        jurisdiction_code=entry.jurisdiction_code,
                        citation=entry.citation,
                        source_url=entry.source_url,
                        status="unreachable",
                        old_sha256=entry.sha256,
                        new_sha256=None,
                        affected_rule_ids=list(entry.rule_ids),
                        error=err_msg,
                    )
                )
                continue

            new_sha = fingerprint_text(raw_text)
            old_sha = entry.sha256
            if old_sha is None or _matches_stored_fingerprint(raw_text, old_sha, statute_doc):
                status: DailyItemStatus = "unchanged"
                affected: list[str] = []
            else:
                status = "changed"
                affected = list(entry.rule_ids)

            items.append(
                DailySourceItem(
                    statute_ref=ref,
                    jurisdiction_code=entry.jurisdiction_code,
                    citation=entry.citation,
                    source_url=entry.source_url,
                    status=status,
                    old_sha256=old_sha,
                    new_sha256=new_sha,
                    affected_rule_ids=affected,
                )
            )
    finally:
        if owns_http:
            active_http.close()

    downgraded_rules: list[str] = []
    if apply:
        def _reuse_fetched(
            entry: SourceEntry, _client: httpx.Client
        ) -> tuple[str | None, str | None]:
            return fetched_cache.get(entry.statute_ref, (None, "Source not fetched"))

        day11_report = check_sources(
            pack_path,
            fetcher=_reuse_fetched,
            delay_seconds=0.0,
            update_files=True,
            today=checked_date,
        )
        downgraded_rules = list(day11_report.downgraded_rules)

    report = DailyCheckReport(
        checked_at=checked_at,
        pack_path=str(pack_path),
        applied=apply,
        total_sources=len(items),
        unchanged=sum(1 for i in items if i.status == "unchanged"),
        changed=sum(1 for i in items if i.status == "changed"),
        unreachable=sum(1 for i in items if i.status == "unreachable"),
        downgraded_rules=downgraded_rules,
        items=items,
    )

    if report_path is not None:
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(format_daily_report_markdown(report), encoding="utf-8")

    return report
