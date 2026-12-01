"""Read-only database rule diff and append-only rule import audit trail.

- ``diff_rules_against_db`` compares an audited rewrite file against the current
  PostgreSQL ``rules`` table for a place (new, changed side-by-side, retired, unchanged)
  without writing anything.
- Audit trail helpers (Step 3) record every real import in an append-only table.
"""

from __future__ import annotations

import hashlib
import textwrap
from collections.abc import Sequence
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

from engine.db.connection import connect
from engine.packs.importer import RuleImportError, _load_import_items

DiffKind = Literal["new", "changed", "retired", "unchanged"]


class RuleDiffItem(BaseModel):
    """Rule-by-rule comparison entry between PostgreSQL and an incoming import file."""

    rule_id: str
    kind: DiffKind
    old_text: str | None = None
    new_text: str | None = None
    old_citation: str | None = None
    new_citation: str | None = None
    changed_fields: list[str] = Field(default_factory=list)


class RuleDiffReport(BaseModel):
    """Complete read-only diff report for ``python -m engine rules diff``."""

    place: str
    import_file: str
    pack_id: str = ""
    new: list[RuleDiffItem] = Field(default_factory=list)
    changed: list[RuleDiffItem] = Field(default_factory=list)
    retired: list[RuleDiffItem] = Field(default_factory=list)
    unchanged: list[RuleDiffItem] = Field(default_factory=list)


def sha256_rule_text(text: str | None) -> str | None:
    """Return hex SHA-256 of normalized rule text, or None when absent."""
    if text is None:
        return None
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def load_current_rules_from_db(
    place: str,
    *,
    database_url: str | None = None,
    pack_id: str | None = None,
) -> tuple[str, dict[str, dict[str, Any]]]:
    """Read active rules for ``place`` strictly from PostgreSQL (no writes)."""
    code = place.strip().upper()
    if not code:
        raise RuleImportError("--place is required")

    with connect(database_url, register_pgvector=False) as conn:
        with conn.cursor() as cur:
            if pack_id:
                resolved_pack_id = pack_id
            else:
                cur.execute(
                    """
                    SELECT pack_id
                    FROM pack_metadata
                    ORDER BY loaded_at DESC
                    LIMIT 1
                    """
                )
                row = cur.fetchone()
                resolved_pack_id = str(row[0]) if row is not None else ""

            if resolved_pack_id:
                cur.execute(
                    """
                    SELECT id, text, citation, plain, plain_es, full_es, gaps, status,
                           review_by, review_reason
                    FROM rules
                    WHERE pack_id = %s AND jurisdiction_code = %s
                    ORDER BY id
                    """,
                    (resolved_pack_id, code),
                )
            else:
                cur.execute(
                    """
                    SELECT id, text, citation, plain, plain_es, full_es, gaps, status,
                           review_by, review_reason
                    FROM rules
                    WHERE jurisdiction_code = %s
                    ORDER BY id
                    """,
                    (code,),
                )
            rows = cur.fetchall()

    current: dict[str, dict[str, Any]] = {}
    for row in rows:
        rid = str(row[0])
        current[rid] = {
            "id": rid,
            "text": str(row[1]),
            "citation": str(row[2]) if row[2] is not None else None,
            "plain": str(row[3]) if len(row) > 3 and row[3] is not None else None,
            "plain_es": str(row[4]) if len(row) > 4 and row[4] is not None else None,
            "full_es": str(row[5]) if len(row) > 5 and row[5] is not None else None,
            "gaps": _norm_gaps(row[6]) if len(row) > 6 else [],
            "status": str(row[7]) if len(row) > 7 and row[7] is not None else "not_confirmed",
            "review_by": str(row[8]) if len(row) > 8 and row[8] is not None else None,
            "review_reason": str(row[9]) if len(row) > 9 and row[9] is not None else None,
        }
    return resolved_pack_id, current


def _norm_opt_str(value: Any) -> str | None:
    if value is None:
        return None
    s = str(value).strip()
    return s or None


def _norm_gaps(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(g).strip() for g in value if str(g).strip()]


def diff_rules_against_db(
    import_file: Path,
    *,
    place: str,
    database_url: str | None = None,
    pack_id: str | None = None,
) -> RuleDiffReport:
    """Compare an audited rewrite file against the current DB rules for ``place`` (no writes)."""
    code = place.strip().upper()
    if not code:
        raise RuleImportError("--place is required")

    incoming_items = _load_import_items(import_file)
    resolved_pack_id, current_by_id = load_current_rules_from_db(
        code, database_url=database_url, pack_id=pack_id
    )

    new_items: list[RuleDiffItem] = []
    changed_items: list[RuleDiffItem] = []
    unchanged_items: list[RuleDiffItem] = []
    explicit_retired_items: list[RuleDiffItem] = []
    seen_ids: set[str] = set()

    for idx, item in enumerate(incoming_items):
        rid = str(item.get("id") or "").strip()
        if not rid:
            raise RuleImportError(f"Rule entry #{idx} is missing required 'id'")
        if rid in seen_ids:
            raise RuleImportError(f"Duplicate rule id '{rid}' in {import_file}")
        seen_ids.add(rid)

        raw_text = item.get("text")
        existing = current_by_id.get(rid)
        if raw_text is None:
            # In packs/audited/<ST>/final-rules.yaml, text: null explicitly marks a rule retired.
            if existing is not None:
                explicit_retired_items.append(
                    RuleDiffItem(
                        rule_id=rid,
                        kind="retired",
                        old_text=existing["text"],
                        new_text=None,
                        old_citation=existing["citation"],
                        new_citation=None,
                    )
                )
            continue

        new_text = str(raw_text).strip()
        new_citation = _norm_opt_str(item.get("citation"))
        new_plain = _norm_opt_str(item.get("plain"))
        new_plain_es = _norm_opt_str(item.get("plain_es"))
        new_full_es = _norm_opt_str(item.get("full_es"))
        new_gaps = _norm_gaps(item.get("gaps"))
        new_review_by = _norm_opt_str(item.get("review_by"))
        new_review_reason = _norm_opt_str(item.get("review_reason"))

        if existing is None:
            new_items.append(
                RuleDiffItem(
                    rule_id=rid,
                    kind="new",
                    old_text=None,
                    new_text=new_text,
                    old_citation=None,
                    new_citation=new_citation,
                )
            )
            continue

        changed_fields: list[str] = []
        if existing["text"].strip() != new_text:
            changed_fields.append("text")
        if _norm_opt_str(existing["citation"]) != new_citation:
            changed_fields.append("citation")
        if _norm_opt_str(existing["plain"]) != new_plain:
            changed_fields.append("plain")
        if _norm_opt_str(existing["plain_es"]) != new_plain_es:
            changed_fields.append("plain_es")
        if _norm_opt_str(existing["full_es"]) != new_full_es:
            changed_fields.append("full_es")
        if list(existing["gaps"]) != new_gaps:
            changed_fields.append("gaps")
        if _norm_opt_str(existing.get("review_by")) != new_review_by:
            changed_fields.append("review_by")
        if _norm_opt_str(existing.get("review_reason")) != new_review_reason:
            changed_fields.append("review_reason")

        if changed_fields:
            changed_items.append(
                RuleDiffItem(
                    rule_id=rid,
                    kind="changed",
                    old_text=existing["text"],
                    new_text=new_text,
                    old_citation=existing["citation"],
                    new_citation=new_citation,
                    changed_fields=changed_fields,
                )
            )
        else:
            unchanged_items.append(
                RuleDiffItem(
                    rule_id=rid,
                    kind="unchanged",
                    old_text=existing["text"],
                    new_text=new_text,
                    old_citation=existing["citation"],
                    new_citation=new_citation,
                )
            )

    retired_items: list[RuleDiffItem] = list(explicit_retired_items)
    for rid in sorted(current_by_id):
        if rid not in seen_ids:
            existing = current_by_id[rid]
            retired_items.append(
                RuleDiffItem(
                    rule_id=rid,
                    kind="retired",
                    old_text=existing["text"],
                    new_text=None,
                    old_citation=existing["citation"],
                    new_citation=None,
                )
            )
    retired_items.sort(key=lambda i: i.rule_id)

    return RuleDiffReport(
        place=code,
        import_file=str(import_file),
        pack_id=resolved_pack_id,
        new=new_items,
        changed=changed_items,
        retired=retired_items,
        unchanged=unchanged_items,
    )


def _format_side_by_side(old_text: str, new_text: str, *, col_width: int = 44) -> list[str]:
    """Render two wrapped text blocks side by side for human review."""
    old_lines = textwrap.wrap(old_text.strip() or "(empty)", width=col_width) or ["(empty)"]
    new_lines = textwrap.wrap(new_text.strip() or "(empty)", width=col_width) or ["(empty)"]
    max_len = max(len(old_lines), len(new_lines))
    header = f"  {'OLD (database)'.ljust(col_width)} | {'NEW (import)'.ljust(col_width)}"
    sep = f"  {'-' * col_width}-+-{'-' * col_width}"
    rendered = [header, sep]
    for i in range(max_len):
        left = old_lines[i] if i < len(old_lines) else ""
        right = new_lines[i] if i < len(new_lines) else ""
        rendered.append(f"  {left.ljust(col_width)} | {right}")
    return rendered


def format_rule_diff(report: RuleDiffReport, *, col_width: int = 44) -> str:
    """Format a human-readable rule-by-rule diff report with side-by-side changes."""
    lines = [
        f"Diff for {report.place} against database ({report.import_file}):",
        (
            f"Summary: new={len(report.new)}, changed={len(report.changed)}, "
            f"retired={len(report.retired)}, unchanged={len(report.unchanged)}"
        ),
        "",
    ]

    lines.append(f"NEW ({len(report.new)}):")
    if not report.new:
        lines.append("  (none)")
    else:
        for item in report.new:
            cite = f" [{item.new_citation}]" if item.new_citation else ""
            lines.append(f"  + {item.rule_id}{cite}: {item.new_text}")
    lines.append("")

    lines.append(f"CHANGED ({len(report.changed)}):")
    if not report.changed:
        lines.append("  (none)")
    else:
        for item in report.changed:
            fields = ", ".join(item.changed_fields)
            lines.append(f"  ~ {item.rule_id} (fields: {fields})")
            lines.extend(
                _format_side_by_side(
                    item.old_text or "",
                    item.new_text or "",
                    col_width=col_width,
                )
            )
    lines.append("")

    lines.append(f"RETIRED ({len(report.retired)}):")
    if not report.retired:
        lines.append("  (none)")
    else:
        for item in report.retired:
            lines.append(f"  - {item.rule_id}: {item.old_text}")
    lines.append("")

    lines.append(f"UNCHANGED ({len(report.unchanged)}):")
    if not report.unchanged:
        lines.append("  (none)")
    else:
        for item in report.unchanged:
            lines.append(f"  = {item.rule_id}")
    lines.append("")

    return "\n".join(lines)


class RuleImportAuditEntry(BaseModel):
    """One row to append to ``rule_import_audit`` during a real import or finalize."""

    rule_id: str
    place: str
    old_text_hash: str | None = None
    new_text_hash: str | None = None
    approved_by: str
    approved_on: date
    source_file_sha256: str
    imported_at: datetime | None = None
    action: str = "import"
    approval_stage: str | None = None


class RuleImportAuditRecord(BaseModel):
    """One immutable row read back from ``rule_import_audit``."""

    id: int
    rule_id: str
    place: str
    old_text_hash: str | None = None
    new_text_hash: str | None = None
    approved_by: str
    approved_on: date
    source_file_sha256: str
    imported_at: datetime
    action: str = "import"
    approval_stage: str | None = None


def append_import_audit_rows(
    entries: Sequence[RuleImportAuditEntry],
    *,
    database_url: str | None = None,
) -> int:
    """Append audit rows to ``rule_import_audit`` (INSERT only; never updates or deletes)."""
    if not entries:
        return 0
    with connect(database_url, register_pgvector=False) as conn:
        with conn.cursor() as cur:
            for entry in entries:
                ts = entry.imported_at or datetime.now(UTC)
                cur.execute(
                    """
                    INSERT INTO rule_import_audit (
                        rule_id, place, old_text_hash, new_text_hash,
                        approved_by, approved_on, source_file_sha256, imported_at,
                        action, approval_stage
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        entry.rule_id,
                        entry.place.strip().upper(),
                        entry.old_text_hash,
                        entry.new_text_hash,
                        entry.approved_by,
                        entry.approved_on,
                        entry.source_file_sha256,
                        ts,
                        entry.action,
                        entry.approval_stage,
                    ),
                )
        conn.commit()
    return len(entries)


def get_import_history(
    place: str,
    *,
    database_url: str | None = None,
    limit: int | None = None,
) -> list[RuleImportAuditRecord]:
    """Read append-only import history for ``place`` ordered oldest-to-newest."""
    code = place.strip().upper()
    if not code:
        raise RuleImportError("--place is required")

    with connect(database_url, register_pgvector=False) as conn:
        with conn.cursor() as cur:
            if limit is not None and limit > 0:
                cur.execute(
                    """
                    SELECT id, rule_id, place, old_text_hash, new_text_hash,
                           approved_by, approved_on, source_file_sha256, imported_at,
                           action, approval_stage
                    FROM rule_import_audit
                    WHERE place = %s
                    ORDER BY imported_at DESC, id DESC
                    LIMIT %s
                    """,
                    (code, limit),
                )
                rows = list(reversed(cur.fetchall()))
            else:
                cur.execute(
                    """
                    SELECT id, rule_id, place, old_text_hash, new_text_hash,
                           approved_by, approved_on, source_file_sha256, imported_at,
                           action, approval_stage
                    FROM rule_import_audit
                    WHERE place = %s
                    ORDER BY imported_at ASC, id ASC
                    """,
                    (code,),
                )
                rows = cur.fetchall()

    records: list[RuleImportAuditRecord] = []
    for row in rows:
        raw_on = row[6]
        approved_on = (
            raw_on if isinstance(raw_on, date) else date.fromisoformat(str(raw_on))
        )
        raw_ts = row[8]
        imported_at = (
            raw_ts
            if isinstance(raw_ts, datetime)
            else datetime.fromisoformat(str(raw_ts))
        )
        action = str(row[9]) if len(row) > 9 and row[9] is not None else "import"
        stage = str(row[10]) if len(row) > 10 and row[10] is not None else None
        records.append(
            RuleImportAuditRecord(
                id=int(str(row[0])),
                rule_id=str(row[1]),
                place=str(row[2]),
                old_text_hash=str(row[3]) if row[3] is not None else None,
                new_text_hash=str(row[4]) if row[4] is not None else None,
                approved_by=str(row[5]),
                approved_on=approved_on,
                source_file_sha256=str(row[7]),
                imported_at=imported_at,
                action=action,
                approval_stage=stage,
            )
        )
    return records


def format_import_history(place: str, records: Sequence[RuleImportAuditRecord]) -> str:
    """Format the append-only import audit history as a readable Markdown table."""
    code = place.strip().upper()
    if not records:
        return f"No import history recorded for {code}.\n"
    lines = [
        f"Import history for {code} ({len(records)} rows):",
        "",
        (
            "| Time (UTC) | Action | Stage | Rule ID | Old Hash | New Hash | "
            "Approved By | Approved On | Source SHA-256 |"
        ),
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for rec in records:
        ts_str = rec.imported_at.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        old_h = rec.old_text_hash[:12] if rec.old_text_hash else "-"
        new_h = rec.new_text_hash[:12] if rec.new_text_hash else "-"
        src_h = rec.source_file_sha256[:12]
        stage_str = rec.approval_stage or "-"
        lines.append(
            f"| {ts_str} | {rec.action} | {stage_str} | {rec.rule_id} | {old_h} | {new_h} | "
            f"{rec.approved_by} | {rec.approved_on.isoformat()} | {src_h} |"
        )
    lines.append("")
    return "\n".join(lines)

