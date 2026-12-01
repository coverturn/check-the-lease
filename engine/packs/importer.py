"""Validated importer for place-by-place audited rule rewrites (e.g. rewrite/TX-final-rules.yaml).

Enforces strict provenance checks before touching any pack file:
- ``approved_by`` must be provided and non-blank.
- Every referenced statute file must exist under ``<pack_path>/statutes/<PLACE>/``.
- Every quote in ``quotes`` must be an exact whitespace-collapsed substring of its statute file.
- Rules for ``<PLACE>`` absent from the import file are marked ``retired`` (never silently lost).
- ``dry_run=True`` runs every validation and reports planned changes without writing files.
"""

from __future__ import annotations

from datetime import date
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


def import_rules_for_place(
    import_file: Path,
    *,
    place: str,
    approved_by: str | None,
    approved_on: date | str,
    pack_path: Path,
    dry_run: bool = False,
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
            raise RuleImportError(
                f"Rule '{rule_id}' uses unknown clause_types: {unknown_types}"
            )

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
        citation_val = (
            str(item["citation"]).strip() if item.get("citation") is not None else None
        )
        if citation_val == "":
            citation_val = None

        imported_rule = Rule(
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
        imported_rules.append(imported_rule)
        if existing is None:
            added_ids.append(rule_id)
        else:
            updated_ids.append(rule_id)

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

    return summary
