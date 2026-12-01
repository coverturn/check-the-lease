"""Validated importer for place-by-place audited rule rewrites (e.g. rewrite/TX-final-rules.yaml).

Enforces strict provenance checks before touching any pack file:
- ``approved_by`` must be provided and non-blank.
- Every referenced statute file must exist under ``<pack_path>/statutes/<PLACE>/``.
- Every quote in ``quotes`` must be an exact whitespace-collapsed substring of its statute file.
- Rules for ``<PLACE>`` absent from the import file are marked ``retired`` (never silently lost).
- ``dry_run=True`` runs every validation and reports planned changes without writing files.
"""

from __future__ import annotations

import hashlib
import re
from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field

from engine.packs.loader import PackLoadError, _parse_front_matter_markdown, load_pack
from engine.packs.schema import Rule, RuleQuote


class RuleImportError(Exception):
    """Raised when an audited rule import fails validation and is refused."""


class RuleImportSummary(BaseModel):
    """Summary of changes applied (or planned under ``--dry-run``) by a rule import."""

    place: str
    pack_path: str
    dry_run: bool
    approved_by: str
    approved_on: date
    added: list[str] = Field(default_factory=list)
    updated: list[str] = Field(default_factory=list)
    retired: list[str] = Field(default_factory=list)
    already_retired: list[str] = Field(default_factory=list)
    source_file_sha256: str | None = None
    audit_rows_recorded: int = 0


class PlaceBatchImportResult(BaseModel):
    """Per-place validation/import outcome produced by ``rules import-dir``."""

    place: str
    file: str
    would_import: int = 0
    refused: int = 0
    reasons: list[str] = Field(default_factory=list)
    imported: bool = False
    approved_by: str | None = None
    approved_on: str | None = None


class BatchImportSummary(BaseModel):
    """Aggregate result of ``python -m engine rules import-dir``."""

    folder: str
    pack_path: str
    dry_run: bool
    places: list[PlaceBatchImportResult] = Field(default_factory=list)

    @property
    def has_refusals(self) -> bool:
        return any(p.refused > 0 for p in self.places)


_FINAL_RULES_FILENAME_RE = re.compile(r"^([A-Za-z]{2})-final-rules\.yaml$")


def collapse_whitespace(text: str) -> str:
    """Collapse all runs of whitespace to single ASCII spaces for exact quote matching."""
    return " ".join(text.split())


def resolve_statute_file(pack_path: Path, place: str, ref_or_filename: str) -> tuple[Path, str]:
    """Resolve a statute filename or ``PLACE/stem`` ref inside ``<pack>/statutes/<PLACE>/``.

    Returns ``(absolute_md_path, canonical_statute_ref)``. Refuses path traversal.
    """
    raw = ref_or_filename.strip()
    if not raw or ".." in raw or raw.startswith("/") or "\\" in raw:
        raise RuleImportError(f"Invalid statute file reference '{ref_or_filename}'")

    code = place.strip().upper()
    if "/" in raw:
        prefix, rest = raw.split("/", 1)
        if prefix.upper() != code or "/" in rest:
            raise RuleImportError(
                f"Statute reference '{ref_or_filename}' does not belong to place '{code}'"
            )
        filename = rest if rest.endswith(".md") else f"{rest}.md"
    else:
        filename = raw if raw.endswith(".md") else f"{raw}.md"

    statutes_dir = (pack_path / "statutes" / code).resolve()
    md_path = (statutes_dir / filename).resolve()
    if statutes_dir not in md_path.parents:
        raise RuleImportError(f"Statute reference '{ref_or_filename}' escapes statutes/{code}/")
    if not md_path.is_file():
        raise RuleImportError(f"Statute file does not exist: statutes/{code}/{filename}")

    canonical_ref = f"{code}/{md_path.stem}"
    return md_path, canonical_ref


def _load_import_items(import_file: Path) -> list[dict[str, Any]]:
    if not import_file.is_file():
        raise RuleImportError(f"Import file not found: {import_file}")
    try:
        raw = yaml.safe_load(import_file.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise RuleImportError(f"Could not read YAML import file {import_file}: {exc}") from exc

    if isinstance(raw, dict) and isinstance(raw.get("rules"), list):
        items = raw["rules"]
    elif isinstance(raw, list):
        items = raw
    else:
        raise RuleImportError(
            f"Expected a YAML list of rules (or 'rules' mapping) in {import_file}"
        )

    if not items:
        raise RuleImportError(f"Import file {import_file} contains no rules")
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            raise RuleImportError(f"Rule entry #{idx} in {import_file} must be a mapping")
    return items


def _serialize_rule(rule: Rule) -> dict[str, Any]:
    """Serialize a Rule to clean YAML-friendly dict keeping compact readable fields."""
    data: dict[str, Any] = {
        "id": rule.id,
    }
    if rule.plain:
        data["plain"] = rule.plain
    if rule.plain_es:
        data["plain_es"] = rule.plain_es
    data["text"] = rule.text
    if rule.full_es:
        data["full_es"] = rule.full_es
    if rule.gaps:
        data["gaps"] = list(rule.gaps)
    data["citation"] = rule.citation
    data["clause_types"] = list(rule.clause_types)
    data["statute_refs"] = list(rule.statute_refs)
    if rule.quotes:
        data["quotes"] = [{"file": q.file, "quote": q.quote} for q in rule.quotes]
    if rule.source_url:
        data["source_url"] = rule.source_url
    if rule.last_checked is not None:
        data["last_checked"] = rule.last_checked.isoformat()
    data["status"] = rule.status
    if rule.approved_by:
        data["approved_by"] = rule.approved_by
    if rule.note:
        data["note"] = rule.note
    data["applies_to"] = list(rule.applies_to)
    data["retired"] = rule.retired
    data["superseded_by"] = rule.superseded_by
    if rule.severity_weight is not None:
        data["severity_weight"] = rule.severity_weight
    if rule.template:
        data["template"] = True
    return data


def _validate_rule_item(
    idx: int,
    item: dict[str, Any],
    *,
    code: str,
    import_file: Path,
    pack_path: Path,
    allowed_clause_types: set[str],
    existing_by_id: dict[str, Rule],
    seen_ids: set[str],
    read_statute: Callable[[Path], tuple[dict[str, Any], str, str]],
    approver: str | None,
    approval_date: date | None,
) -> Rule:
    """Validate one raw rule mapping from an audited rewrite file and return a ``Rule``."""
    rule_id = str(item.get("id") or "").strip()
    if not rule_id:
        raise RuleImportError(f"Rule entry #{idx} is missing required 'id'")
    if rule_id in seen_ids:
        raise RuleImportError(f"Duplicate rule id '{rule_id}' in {import_file}")
    seen_ids.add(rule_id)

    text = str(item.get("text") or "").strip()
    if not text:
        raise RuleImportError(f"Rule '{rule_id}' is missing required 'text'")

    raw_refs = item.get("statute_refs") or []
    if not isinstance(raw_refs, list):
        raise RuleImportError(f"Rule '{rule_id}' field 'statute_refs' must be a list")

    canonical_refs: list[str] = []
    primary_source_url: str | None = None
    for raw_ref in raw_refs:
        md_path, canonical_ref = resolve_statute_file(pack_path, code, str(raw_ref))
        meta, _body, _collapsed = read_statute(md_path)
        if primary_source_url is None and meta.get("source_url"):
            primary_source_url = str(meta["source_url"]).strip()
        if canonical_ref not in canonical_refs:
            canonical_refs.append(canonical_ref)

    raw_quotes = item.get("quotes") or []
    if not isinstance(raw_quotes, list):
        raise RuleImportError(f"Rule '{rule_id}' field 'quotes' must be a list")
    if canonical_refs and not raw_quotes:
        raise RuleImportError(
            f"Rule '{rule_id}' references statute files but has no supporting quotes"
        )

    validated_quotes: list[RuleQuote] = []
    for q_idx, raw_q in enumerate(raw_quotes):
        if not isinstance(raw_q, dict):
            raise RuleImportError(
                f"Rule '{rule_id}' quote #{q_idx} must be a mapping with 'file' and 'quote'"
            )
        q_file = str(raw_q.get("file") or "").strip()
        q_text = str(raw_q.get("quote") or "").strip()
        if not q_file or not q_text:
            raise RuleImportError(
                f"Rule '{rule_id}' quote #{q_idx} must provide non-empty 'file' and 'quote'"
            )
        md_path, canonical_ref = resolve_statute_file(pack_path, code, q_file)
        meta, _body, collapsed_body = read_statute(md_path)
        if collapse_whitespace(q_text) not in collapsed_body:
            raise RuleImportError(
                f"Rule '{rule_id}' quote #{q_idx} is not an exact substring of "
                f"statutes/{code}/{md_path.name}"
            )
        if primary_source_url is None and meta.get("source_url"):
            primary_source_url = str(meta["source_url"]).strip()
        if canonical_ref not in canonical_refs:
            canonical_refs.append(canonical_ref)
        validated_quotes.append(RuleQuote(file=md_path.name, quote=q_text))

    existing = existing_by_id.get(rule_id)
    if "clause_types" in item and item["clause_types"] is not None:
        clause_types = [str(ct).strip() for ct in item["clause_types"]]
    elif existing is not None:
        clause_types = list(existing.clause_types)
    else:
        clause_types = []
    unknown_types = [ct for ct in clause_types if ct not in allowed_clause_types]
    if unknown_types:
        raise RuleImportError(f"Rule '{rule_id}' uses unknown clause_types: {unknown_types}")

    applies_to = (
        [str(a).strip() for a in item["applies_to"]]
        if item.get("applies_to")
        else (list(existing.applies_to) if existing is not None else ["renter", "landlord"])
    )
    explicit_url = str(item.get("source_url") or "").strip() or None
    resolved_source_url = explicit_url or primary_source_url

    plain_val = str(item["plain"]).strip() if item.get("plain") else None
    plain_es_val = str(item["plain_es"]).strip() if item.get("plain_es") else None
    full_es_val = str(item["full_es"]).strip() if item.get("full_es") else None
    raw_gaps = item.get("gaps")
    if raw_gaps is None:
        gaps_val: list[str] = []
    elif isinstance(raw_gaps, list):
        gaps_val = [str(g).strip() for g in raw_gaps if str(g).strip()]
    else:
        raise RuleImportError(f"Rule '{rule_id}' field 'gaps' must be a list of strings")
    note_val = str(item["note"]).strip() if item.get("note") else None
    citation_val = str(item["citation"]).strip() if item.get("citation") is not None else None
    if citation_val == "":
        citation_val = None

    return Rule(
        id=rule_id,
        plain=plain_val,
        plain_es=plain_es_val,
        text=text,
        full_es=full_es_val,
        gaps=gaps_val,
        citation=citation_val,
        clause_types=clause_types,
        statute_refs=canonical_refs,
        quotes=validated_quotes,
        source_url=resolved_source_url,
        last_checked=approval_date,
        status="confirmed",
        approved_by=approver,
        note=note_val,
        applies_to=applies_to,
        retired=False,
        superseded_by=None,
        severity_weight=(
            item.get("severity_weight")
            if "severity_weight" in item
            else (existing.severity_weight if existing is not None else None)
        ),
        template=bool(
            item.get("template", existing.template if existing is not None else False)
        ),
    )


def import_rules_for_place(
    import_file: Path,
    *,
    place: str,
    approved_by: str | None,
    approved_on: date | str,
    pack_path: Path,
    dry_run: bool = False,
    database_url: str | None = None,
) -> RuleImportSummary:
    """Validate and import an audited rewrite file for ``place`` into ``pack_path``."""
    approver = (approved_by or "").strip()
    if not approver:
        raise RuleImportError("Refused: --approved-by is required and cannot be blank.")

    if isinstance(approved_on, str):
        try:
            approval_date = date.fromisoformat(approved_on.strip())
        except ValueError as exc:
            raise RuleImportError(
                f"Invalid --approved-on date '{approved_on}' (expected YYYY-MM-DD)"
            ) from exc
    else:
        approval_date = approved_on

    code = place.strip().upper()
    if not code:
        raise RuleImportError("--place is required")

    try:
        pack = load_pack(pack_path)
    except PackLoadError as exc:
        raise RuleImportError(f"Could not load target pack {pack_path}: {exc}") from exc

    if code not in pack.config.jurisdictions:
        raise RuleImportError(f"Place '{code}' is not declared in {pack_path / 'pack.yaml'}")

    allowed_clause_types = set(pack.config.clause_types)
    existing_rules = pack.rules.get(code, [])
    existing_by_id = {r.id: r for r in existing_rules}

    incoming_items = _load_import_items(import_file)
    statute_cache: dict[Path, tuple[dict[str, Any], str, str]] = {}

    def read_statute(md_path: Path) -> tuple[dict[str, Any], str, str]:
        if md_path not in statute_cache:
            try:
                meta, body = _parse_front_matter_markdown(md_path)
            except PackLoadError as exc:
                raise RuleImportError(f"Invalid statute file {md_path.name}: {exc}") from exc
            statute_cache[md_path] = (meta, body, collapse_whitespace(body))
        return statute_cache[md_path]

    seen_ids: set[str] = set()
    imported_rules: list[Rule] = []
    added_ids: list[str] = []
    updated_ids: list[str] = []

    for idx, item in enumerate(incoming_items):
        imported_rule = _validate_rule_item(
            idx,
            item,
            code=code,
            import_file=import_file,
            pack_path=pack_path,
            allowed_clause_types=allowed_clause_types,
            existing_by_id=existing_by_id,
            seen_ids=seen_ids,
            read_statute=read_statute,
            approver=approver,
            approval_date=approval_date,
        )
        imported_rules.append(imported_rule)
        if imported_rule.id not in existing_by_id:
            added_ids.append(imported_rule.id)
        else:
            updated_ids.append(imported_rule.id)

    # Rules currently in the place's file that are NOT in the imported file become retired.
    retired_ids: list[str] = []
    already_retired_ids: list[str] = []
    final_rules: list[Rule] = list(imported_rules)
    for existing in existing_rules:
        if existing.id in seen_ids:
            continue
        if existing.status == "retired" and existing.retired:
            already_retired_ids.append(existing.id)
            final_rules.append(existing)
        else:
            retired_ids.append(existing.id)
            final_rules.append(
                existing.model_copy(
                    update={
                        "status": "retired",
                        "retired": True,
                    }
                )
            )

    source_file_sha256 = hashlib.sha256(import_file.read_bytes()).hexdigest()
    summary = RuleImportSummary(
        place=code,
        pack_path=str(pack_path),
        dry_run=dry_run,
        approved_by=approver,
        approved_on=approval_date,
        added=added_ids,
        updated=updated_ids,
        retired=retired_ids,
        already_retired=already_retired_ids,
        source_file_sha256=source_file_sha256,
    )

    if dry_run:
        return summary

    rules_file = pack_path / "rules" / f"{code}.yaml"
    rules_file.parent.mkdir(parents=True, exist_ok=True)
    serialized = [_serialize_rule(rule) for rule in final_rules]
    rules_file.write_text(
        yaml.safe_dump(serialized, allow_unicode=True, sort_keys=False, width=100),
        encoding="utf-8",
    )

    # Reload the full pack to verify the written file passes all schema checks.
    try:
        load_pack(pack_path)
    except PackLoadError as exc:
        raise RuleImportError(f"Pack validation failed after writing {rules_file}: {exc}") from exc

    # Append one immutable audit row per affected rule when a database is configured.
    from engine.db.audit import (
        RuleImportAuditEntry,
        append_import_audit_rows,
        sha256_rule_text,
    )
    from engine.db.config import get_database_url

    resolved_db_url = database_url if database_url is not None else get_database_url()
    if resolved_db_url:
        now_utc = datetime.now(UTC)
        audit_entries: list[RuleImportAuditEntry] = []
        for imported_rule in imported_rules:
            prev = existing_by_id.get(imported_rule.id)
            audit_entries.append(
                RuleImportAuditEntry(
                    rule_id=imported_rule.id,
                    place=code,
                    old_text_hash=sha256_rule_text(prev.text) if prev is not None else None,
                    new_text_hash=sha256_rule_text(imported_rule.text),
                    approved_by=approver,
                    approved_on=approval_date,
                    source_file_sha256=source_file_sha256,
                    imported_at=now_utc,
                )
            )
        for retired_id in retired_ids:
            prev = existing_by_id[retired_id]
            audit_entries.append(
                RuleImportAuditEntry(
                    rule_id=retired_id,
                    place=code,
                    old_text_hash=sha256_rule_text(prev.text),
                    new_text_hash=None,
                    approved_by=approver,
                    approved_on=approval_date,
                    source_file_sha256=source_file_sha256,
                    imported_at=now_utc,
                )
            )
        recorded = append_import_audit_rows(audit_entries, database_url=resolved_db_url)
        summary = summary.model_copy(update={"audit_rows_recorded": recorded})

    return summary


def load_place_approvals(approvals_path: Path) -> dict[str, tuple[str, date]]:
    """Load per-place ``{ST: {approved_by, approved_on}}`` approvals from YAML."""
    if not approvals_path.is_file():
        raise RuleImportError(f"Approvals file not found: {approvals_path}")
    try:
        raw = yaml.safe_load(approvals_path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise RuleImportError(f"Could not read approvals file {approvals_path}: {exc}") from exc
    if not isinstance(raw, dict):
        raise RuleImportError(f"Approvals file {approvals_path} must be a mapping of place -> info")

    parsed: dict[str, tuple[str, date]] = {}
    for raw_place, raw_entry in raw.items():
        code = str(raw_place).strip().upper()
        if not isinstance(raw_entry, dict):
            raise RuleImportError(f"Approval entry for '{code}' must be a mapping")
        approver = str(raw_entry.get("approved_by") or "").strip()
        raw_on = str(raw_entry.get("approved_on") or "").strip()
        if not approver or not raw_on:
            raise RuleImportError(
                f"Approval entry for '{code}' must provide both 'approved_by' and 'approved_on'"
            )
        try:
            approved_on = date.fromisoformat(raw_on)
        except ValueError as exc:
            raise RuleImportError(
                f"Invalid approved_on date '{raw_on}' for '{code}' (expected YYYY-MM-DD)"
            ) from exc
        parsed[code] = (approver, approved_on)
    return parsed


def parse_place_approval_spec(spec: str) -> tuple[str, str, date]:
    """Parse ``ST=approver:YYYY-MM-DD`` CLI approval specs."""
    if "=" not in spec or ":" not in spec.split("=", 1)[1]:
        raise RuleImportError(
            f"Invalid --place-approval '{spec}' (expected PLACE=approver:YYYY-MM-DD)"
        )
    raw_place, rest = spec.split("=", 1)
    raw_approver, raw_date = rest.rsplit(":", 1)
    code = raw_place.strip().upper()
    approver = raw_approver.strip()
    if not code or not approver:
        raise RuleImportError(
            f"Invalid --place-approval '{spec}' (place and approver cannot be blank)"
        )
    try:
        approved_on = date.fromisoformat(raw_date.strip())
    except ValueError as exc:
        raise RuleImportError(
            f"Invalid date in --place-approval '{spec}' (expected YYYY-MM-DD)"
        ) from exc
    return code, approver, approved_on


def format_batch_import_line(result: PlaceBatchImportResult, *, dry_run: bool) -> str:
    """Format the concise one-line-per-place report for ``rules import-dir``."""
    verb = "would import" if dry_run else ("imported" if result.imported else "would import")
    base = f"{result.place}: {verb} {result.would_import}, refused {result.refused}"
    if result.reasons:
        return f"{base} ({'; '.join(result.reasons)})"
    return base


def _discover_final_rule_files(folder: Path) -> list[tuple[str, Path]]:
    if not folder.is_dir():
        raise RuleImportError(f"Import directory not found: {folder}")
    discovered: list[tuple[str, Path]] = []
    for path in sorted(folder.iterdir()):
        if not path.is_file():
            continue
        match = _FINAL_RULES_FILENAME_RE.match(path.name)
        if match:
            discovered.append((match.group(1).upper(), path))
    if not discovered:
        raise RuleImportError(f"No <ST>-final-rules.yaml files found in {folder}")
    discovered.sort(key=lambda item: item[0])
    return discovered


def import_rules_directory(
    folder: Path,
    *,
    pack_path: Path,
    dry_run: bool = False,
    approved_by: str | None = None,
    approved_on: date | str | None = None,
    place_approvals: Mapping[str, tuple[str, date | str]] | None = None,
    database_url: str | None = None,
) -> BatchImportSummary:
    """Validate (and optionally import) every ``<ST>-final-rules.yaml`` file in ``folder``.

    In ``--dry-run`` mode, runs the exact same refusals as ``import_rules_for_place``
    (bad quote, missing statute file, missing approver) and reports per-place counts
    without modifying any file.

    In a real run (``dry_run=False``), explicit per-place ``approved_by`` and
    ``approved_on`` are required; any batch real run without them is refused before
    writing any files.
    """
    discovered = _discover_final_rule_files(folder)
    try:
        pack = load_pack(pack_path)
    except PackLoadError as exc:
        raise RuleImportError(f"Could not load target pack {pack_path}: {exc}") from exc

    # Normalize optional per-place approvals map.
    per_place: dict[str, tuple[str, date]] = {}
    for raw_code, (raw_by, raw_on) in (place_approvals or {}).items():
        code_key = raw_code.strip().upper()
        approver_str = raw_by.strip()
        if isinstance(raw_on, str):
            try:
                parsed_on = date.fromisoformat(raw_on.strip())
            except ValueError as exc:
                raise RuleImportError(
                    f"Invalid approved_on date '{raw_on}' for '{code_key}' (expected YYYY-MM-DD)"
                ) from exc
        else:
            parsed_on = raw_on
        if approver_str:
            per_place[code_key] = (approver_str, parsed_on)

    global_approver = (approved_by or "").strip() or None
    global_date: date | None = None
    if approved_on is not None:
        if isinstance(approved_on, str):
            trimmed = approved_on.strip()
            if trimmed:
                try:
                    global_date = date.fromisoformat(trimmed)
                except ValueError as exc:
                    raise RuleImportError(
                        f"Invalid --approved-on date '{approved_on}' (expected YYYY-MM-DD)"
                    ) from exc
        else:
            global_date = approved_on

    # Real batch run safety guard: require per-place approved_by and approved_on.
    if not dry_run:
        if len(discovered) > 1:
            missing_places = [code for code, _ in discovered if code not in per_place]
            if missing_places:
                raise RuleImportError(
                    "Refused: a real batch run requires explicit --approved-by and "
                    "--approved-on per place (missing per-place approvals for: "
                    f"{', '.join(missing_places)}). Pass --approvals <file.yaml>, "
                    "--place-approval ST=approver:YYYY-MM-DD, or use --dry-run."
                )
        else:
            sole_code = discovered[0][0]
            has_place_approval = sole_code in per_place
            has_cli_approval = bool(global_approver) and global_date is not None
            if not has_place_approval and not has_cli_approval:
                raise RuleImportError(
                    "Refused: a real run requires --approved-by and --approved-on per place "
                    "(or pass --dry-run)."
                )

    allowed_clause_types = set(pack.config.clause_types)
    place_results: list[PlaceBatchImportResult] = []
    ready_to_apply: list[tuple[str, Path, str, date]] = []
    statute_cache: dict[Path, tuple[dict[str, Any], str, str]] = {}

    def read_statute(md_path: Path) -> tuple[dict[str, Any], str, str]:
        if md_path not in statute_cache:
            try:
                meta, body = _parse_front_matter_markdown(md_path)
            except PackLoadError as exc:
                raise RuleImportError(f"Invalid statute file {md_path.name}: {exc}") from exc
            statute_cache[md_path] = (meta, body, collapse_whitespace(body))
        return statute_cache[md_path]

    for code, file_path in discovered:
        approver_for_place: str | None = None
        date_for_place: date | None = None
        if code in per_place:
            approver_for_place, date_for_place = per_place[code]
        else:
            approver_for_place = global_approver
            date_for_place = global_date

        try:
            incoming_items = _load_import_items(file_path)
        except RuleImportError as exc:
            place_results.append(
                PlaceBatchImportResult(
                    place=code,
                    file=str(file_path),
                    would_import=0,
                    refused=1,
                    reasons=[str(exc)],
                    approved_by=approver_for_place,
                    approved_on=date_for_place.isoformat() if date_for_place else None,
                )
            )
            continue

        reasons: list[str] = []
        approval_refused = False
        if not approver_for_place:
            approval_refused = True
            reasons.append("no approver (--approved-by is required)")
        if not dry_run and date_for_place is None:
            approval_refused = True
            reasons.append("missing --approved-on")

        if code not in pack.config.jurisdictions:
            reasons.append(f"place '{code}' is not declared in pack.yaml")
            place_results.append(
                PlaceBatchImportResult(
                    place=code,
                    file=str(file_path),
                    would_import=0,
                    refused=len(incoming_items),
                    reasons=reasons,
                    approved_by=approver_for_place,
                    approved_on=date_for_place.isoformat() if date_for_place else None,
                )
            )
            continue

        existing_by_id = {r.id: r for r in pack.rules.get(code, [])}
        seen_ids: set[str] = set()
        valid_count = 0
        rule_refused_count = 0
        eval_date = date_for_place or datetime.now(UTC).date()
        for idx, item in enumerate(incoming_items):
            try:
                _validate_rule_item(
                    idx,
                    item,
                    code=code,
                    import_file=file_path,
                    pack_path=pack_path,
                    allowed_clause_types=allowed_clause_types,
                    existing_by_id=existing_by_id,
                    seen_ids=seen_ids,
                    read_statute=read_statute,
                    approver=approver_for_place,
                    approval_date=eval_date,
                )
                valid_count += 1
            except RuleImportError as exc:
                rule_refused_count += 1
                reasons.append(str(exc))

        if approval_refused:
            would_import = 0
            refused = len(incoming_items)
        else:
            would_import = valid_count
            refused = rule_refused_count

        imported_flag = False
        if not dry_run and refused == 0 and approver_for_place and date_for_place is not None:
            ready_to_apply.append((code, file_path, approver_for_place, date_for_place))
            imported_flag = True

        place_results.append(
            PlaceBatchImportResult(
                place=code,
                file=str(file_path),
                would_import=would_import,
                refused=refused,
                reasons=reasons,
                imported=imported_flag,
                approved_by=approver_for_place,
                approved_on=date_for_place.isoformat() if date_for_place else None,
            )
        )

    if not dry_run:
        for code, file_path, approver_for_place, date_for_place in ready_to_apply:
            import_rules_for_place(
                file_path,
                place=code,
                approved_by=approver_for_place,
                approved_on=date_for_place,
                pack_path=pack_path,
                dry_run=False,
                database_url=database_url,
            )

    return BatchImportSummary(
        folder=str(folder),
        pack_path=str(pack_path),
        dry_run=dry_run,
        places=place_results,
    )
