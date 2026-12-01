"""Export per-place rule JSON files for the front-end loader.

Shape aligns with ``frontend/src/lib/states.ts`` on ``v2-frontend`` (``code``, ``name``,
``last_checked``, and per-rule ``id``, ``plain``, ``full``, ``citation``, ``quotes``,
``source_url``, ``last_checked``, ``status``).
"""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import TYPE_CHECKING

from pydantic import BaseModel, Field

from engine.packs.json_schema import (
    validate_coverage_json,
    validate_place_rules_json,
)
from engine.packs.loader import PackLoadError, load_pack
from engine.packs.schema import ApprovalStage, Pack, Rule, RuleStatus

if TYPE_CHECKING:
    from engine.db.coverage import CoverageSummary


class ExportedRuleQuote(BaseModel):
    """Supporting verbatim quote attached to an exported rule."""

    file: str
    quote: str


class ExportedRule(BaseModel):
    """One rule formatted for the front-end per-place JSON loader."""

    id: str
    plain: str | None = None
    plain_es: str | None = None
    full: str | None = None
    full_es: str | None = None
    gaps: list[str] = Field(default_factory=list)
    citation: str | None = None
    quotes: list[ExportedRuleQuote] = Field(default_factory=list)
    source_url: str | None = None
    last_checked: str | None = None
    status: RuleStatus
    approval_stage: ApprovalStage | None = None
    review_by: str | None = None
    review_reason: str | None = None


class ExportedPlace(BaseModel):
    """One jurisdiction JSON document written by ``python -m engine rules export``."""

    code: str
    name: str
    last_checked: str | None = None
    confirmed_count: int
    not_confirmed_count: int
    retired_count: int
    rules: list[ExportedRule] = Field(default_factory=list)


def _effective_status(rule: Rule) -> RuleStatus:
    if rule.is_inactive:
        return "retired"
    if rule.is_confirmed:
        return "confirmed"
    return "not_confirmed"


def _effective_quotes(rule: Rule) -> list[ExportedRuleQuote]:
    if rule.quotes:
        return [ExportedRuleQuote(file=q.file, quote=q.quote) for q in rule.quotes]
    if rule.verification.quote:
        if rule.statute_refs:
            ref = rule.statute_refs[0]
            name = ref.split("/", 1)[1] if "/" in ref else ref
            filename = name if name.endswith(".md") else f"{name}.md"
        else:
            filename = ""
        return [ExportedRuleQuote(file=filename, quote=rule.verification.quote)]
    return []


def build_exported_place(code: str, name: str, rules: list[Rule]) -> ExportedPlace:
    """Build the front-end JSON payload for a single jurisdiction."""
    exported: list[ExportedRule] = []
    confirmed_dates: list[date] = []
    confirmed_count = 0
    not_confirmed_count = 0
    retired_count = 0

    for rule in rules:
        status = _effective_status(rule)
        if status == "confirmed":
            confirmed_count += 1
            if rule.effective_last_checked is not None:
                confirmed_dates.append(rule.effective_last_checked)
        elif status == "retired":
            retired_count += 1
        else:
            not_confirmed_count += 1

        checked = rule.effective_last_checked
        exported.append(
            ExportedRule(
                id=rule.id,
                plain=rule.plain,
                plain_es=rule.plain_es,
                full=rule.text,
                full_es=rule.full_es,
                gaps=list(rule.gaps),
                citation=rule.citation,
                quotes=_effective_quotes(rule),
                source_url=rule.effective_source_url,
                last_checked=checked.isoformat() if checked is not None else None,
                status=status,
                approval_stage=rule.approval_stage,
                review_by=rule.review_by.isoformat() if rule.review_by is not None else None,
                review_reason=rule.review_reason,
            )
        )

    latest = max(confirmed_dates).isoformat() if confirmed_dates else None
    return ExportedPlace(
        code=code,
        name=name,
        last_checked=latest,
        confirmed_count=confirmed_count,
        not_confirmed_count=not_confirmed_count,
        retired_count=retired_count,
        rules=exported,
    )


def export_rules_for_place(
    *,
    place: str,
    pack_path: Path,
    out_dir: Path | None = None,
    out_path: Path | None = None,
) -> tuple[Path, ExportedPlace]:
    """Write one front-end JSON file for ``place`` from ``pack_path``."""
    pack = load_pack(pack_path)
    code = place.strip().upper()
    if code not in pack.config.jurisdictions:
        raise PackLoadError(f"Place '{code}' is not declared in {pack_path / 'pack.yaml'}")

    payload = build_exported_place(
        code=code,
        name=pack.jurisdiction_name(code),
        rules=pack.rules.get(code, []),
    )

    serialized = payload.model_dump(mode="json")
    validate_place_rules_json(serialized)

    if out_path is not None:
        target = out_path
    else:
        dest_dir = out_dir if out_dir is not None else (pack_path / "exports")
        target = dest_dir / f"{code}.json"

    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(serialized, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return target, payload


def export_coverage_json(
    *,
    out_dir: Path,
    pack_path: Path | None = None,
    pack: Pack | None = None,
    database_url: str | None = None,
    pack_id: str | None = None,
    require_db: bool = False,
) -> tuple[Path, CoverageSummary]:
    """Write ``coverage.json`` alongside per-place JSON files.

    When ``database_url`` or ``DATABASE_URL`` is configured, coverage totals are
    computed strictly from PostgreSQL (never from YAML files).
    """
    from engine.db.config import get_database_url
    from engine.db.coverage import get_coverage_from_db, get_coverage_from_pack

    resolved_db = database_url if database_url is not None else get_database_url()
    if resolved_db:
        target_pack_id = pack_id
        if target_pack_id is None and pack is not None:
            target_pack_id = pack.config.id
        summary = get_coverage_from_db(resolved_db, pack_id=target_pack_id)
    elif require_db:
        raise PackLoadError(
            "DATABASE_URL or --database-url is required to compute coverage.json from the database."
        )
    else:
        loaded = pack if pack is not None else load_pack(pack_path)
        summary = get_coverage_from_pack(loaded)

    serialized = summary.to_export_payload()
    validate_coverage_json(serialized)

    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / "coverage.json"
    target.write_text(
        json.dumps(serialized, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return target, summary
