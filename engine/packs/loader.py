"""Folder loader and validator for rule packs."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import yaml
from pydantic import ValidationError

from engine.packs.schema import (
    Pack,
    PackConfig,
    Program,
    Rule,
    RuleVerification,
    StatuteDocument,
)


class PackLoadError(Exception):
    """Raised when a pack folder is missing, malformed, or fails schema validation."""


def _read_yaml(path: Path) -> Any:
    """Read and parse a YAML file, raising PackLoadError on any I/O or syntax failure."""
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise PackLoadError(f"Could not read {path}: {exc}") from exc
    try:
        return yaml.safe_load(raw)
    except yaml.YAMLError as exc:
        raise PackLoadError(f"Invalid YAML in {path}: {exc}") from exc


def _load_rules_dir(rules_dir: Path, config: PackConfig) -> dict[str, list[Rule]]:
    """Load and validate all jurisdiction rule files in rules/."""
    if not rules_dir.is_dir():
        raise PackLoadError(f"Missing rules directory: {rules_dir}")

    yaml_files = sorted(rules_dir.glob("*.yaml"))
    if not yaml_files:
        raise PackLoadError(f"No rule YAML files found in {rules_dir}")

    allowed_clause_types = set(config.clause_types)
    seen_ids: set[str] = set()
    rules_by_code: dict[str, list[Rule]] = {}

    for path in yaml_files:
        code = path.stem
        if code not in config.jurisdictions:
            raise PackLoadError(
                f"Rules file {path.name} is for undeclared jurisdiction '{code}'"
            )
        data = _read_yaml(path)
        if not isinstance(data, list):
            raise PackLoadError(f"Expected a list of rules in {path}, got {type(data).__name__}")

        parsed_rules: list[Rule] = []
        for idx, item in enumerate(data):
            try:
                rule = Rule.model_validate(item)
            except ValidationError as exc:
                raise PackLoadError(f"Invalid rule at {path}[{idx}]: {exc}") from exc
            if rule.id in seen_ids:
                raise PackLoadError(f"Duplicate rule id '{rule.id}' in {path}")
            seen_ids.add(rule.id)
            unknown_types = [ct for ct in rule.clause_types if ct not in allowed_clause_types]
            if unknown_types:
                raise PackLoadError(
                    f"Rule '{rule.id}' in {path} uses unknown clause_types: {unknown_types}"
                )
            parsed_rules.append(rule)

        rules_by_code[code] = parsed_rules

    missing = set(config.jurisdictions) - set(rules_by_code)
    if missing:
        raise PackLoadError(
            f"Declared jurisdictions missing from {rules_dir}: {sorted(missing)}"
        )

    return rules_by_code


def _load_programs_dir(programs_dir: Path, config: PackConfig) -> dict[str, list[Program]]:
    """Load and validate optional jurisdiction programme files in programs/."""
    if not programs_dir.exists():
        return {}
    if not programs_dir.is_dir():
        raise PackLoadError(f"Expected programs path to be a directory: {programs_dir}")

    programs_by_code: dict[str, list[Program]] = {}
    for path in sorted(programs_dir.glob("*.yaml")):
        code = path.stem
        if code not in config.jurisdictions:
            raise PackLoadError(
                f"Programs file {path.name} is for undeclared jurisdiction '{code}'"
            )
        data = _read_yaml(path)
        if data is None:
            programs_by_code[code] = []
            continue
        if not isinstance(data, list):
            raise PackLoadError(
                f"Expected a list of programs in {path}, got {type(data).__name__}"
            )
        parsed: list[Program] = []
        for idx, item in enumerate(data):
            try:
                parsed.append(Program.model_validate(item))
            except ValidationError as exc:
                raise PackLoadError(f"Invalid program at {path}[{idx}]: {exc}") from exc
        programs_by_code[code] = parsed

    return programs_by_code


def _load_prompts_dir(prompts_dir: Path) -> dict[str, str]:
    """Load prompt markdown files from prompts/."""
    if not prompts_dir.exists():
        return {}
    if not prompts_dir.is_dir():
        raise PackLoadError(f"Expected prompts path to be a directory: {prompts_dir}")

    prompts: dict[str, str] = {}
    for path in sorted(prompts_dir.glob("*.md")):
        try:
            content = path.read_text(encoding="utf-8").strip()
        except OSError as exc:
            raise PackLoadError(f"Could not read prompt file {path}: {exc}") from exc
        if not content:
            raise PackLoadError(f"Prompt file {path} is empty")
        prompts[path.stem] = content
    return prompts


def _parse_front_matter_markdown(path: Path) -> tuple[dict[str, Any], str]:
    """Parse a markdown file with leading YAML front matter (--- ... ---)."""
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise PackLoadError(f"Could not read statute file {path}: {exc}") from exc

    if not raw.startswith("---"):
        raise PackLoadError(f"Statute file {path} is missing YAML front matter")
    parts = raw.split("---", 2)
    if len(parts) < 3:
        raise PackLoadError(f"Statute file {path} has unterminated YAML front matter")
    try:
        meta = yaml.safe_load(parts[1])
    except yaml.YAMLError as exc:
        raise PackLoadError(f"Invalid YAML front matter in {path}: {exc}") from exc
    if not isinstance(meta, dict):
        raise PackLoadError(f"Front matter in {path} must be a mapping")
    body = parts[2].strip()
    if not body:
        raise PackLoadError(f"Statute file {path} has an empty body")
    return meta, body


def _load_statutes_dir(
    statutes_dir: Path, config: PackConfig
) -> dict[str, StatuteDocument]:
    """Load optional statute markdown files from statutes/<CODE>/*.md."""
    if not statutes_dir.exists():
        return {}
    if not statutes_dir.is_dir():
        raise PackLoadError(f"Expected statutes path to be a directory: {statutes_dir}")

    statutes: dict[str, StatuteDocument] = {}
    for code_dir in sorted(p for p in statutes_dir.iterdir() if p.is_dir()):
        code = code_dir.name
        if code not in config.jurisdictions:
            raise PackLoadError(
                f"Statutes folder {code_dir.name} is for undeclared jurisdiction '{code}'"
            )
        for md_path in sorted(code_dir.glob("*.md")):
            meta, body = _parse_front_matter_markdown(md_path)
            statute_ref = f"{code}/{md_path.stem}"
            try:
                doc = StatuteDocument.model_validate(
                    {
                        "statute_ref": statute_ref,
                        "jurisdiction_code": code,
                        "citation": meta.get("citation"),
                        "source_url": meta.get("source_url"),
                        "date_fetched": meta.get("date_fetched"),
                        "sha256": meta.get("sha256"),
                        "collected_by": meta.get("collected_by"),
                        "filename": md_path.name,
                        "text": body,
                    }
                )
            except ValidationError as exc:
                raise PackLoadError(f"Invalid statute metadata in {md_path}: {exc}") from exc
            statutes[statute_ref] = doc

    return statutes


def _apply_verification_file(
    path: Path, rules_by_code: dict[str, list[Rule]]
) -> dict[str, list[Rule]]:
    """Attach verification records from an optional ``verification.yaml``.

    The file maps rule id to a verification record. It is kept apart from the
    rule files so a regeneration of the rules can never wipe out the record of
    what has been checked. A record for an unknown rule id is an error, so a
    renamed rule cannot silently keep or lose its status.
    """
    if not path.is_file():
        return rules_by_code
    data = _read_yaml(path)
    if not isinstance(data, dict) or not isinstance(data.get("rules", {}), dict):
        raise PackLoadError(f"Expected a 'rules' mapping in {path}")
    records: dict[str, Any] = data.get("rules", {})
    known_ids = {rule.id for rules in rules_by_code.values() for rule in rules}
    unknown = sorted(set(records) - known_ids)
    if unknown:
        raise PackLoadError(f"{path} has verification records for unknown rules: {unknown}")

    updated: dict[str, list[Rule]] = {}
    for code, rules in rules_by_code.items():
        new_rules: list[Rule] = []
        for rule in rules:
            record = records.get(rule.id)
            if record is None:
                new_rules.append(rule)
                continue
            try:
                verification = RuleVerification.model_validate(record)
            except ValidationError as exc:
                raise PackLoadError(
                    f"Invalid verification record for '{rule.id}' in {path}: {exc}"
                ) from exc
            if verification.is_checked and not verification.source_url:
                raise PackLoadError(
                    f"Rule '{rule.id}' is marked {verification.status} in {path} "
                    "without a source_url"
                )
            new_rules.append(rule.model_copy(update={"verification": verification}))
        updated[code] = new_rules
    return updated


def load_pack(pack_path: Path | str | None = None) -> Pack:
    """Load and validate a pack from pack_path or the PACK_PATH environment variable."""
    raw_path = str(pack_path) if pack_path is not None else os.environ.get("PACK_PATH", "")
    if not raw_path.strip():
        raise PackLoadError("PACK_PATH environment variable is not set")

    root = Path(raw_path).expanduser()
    if not root.is_dir():
        raise PackLoadError(f"Pack directory does not exist: {root}")

    manifest_path = root / "pack.yaml"
    if not manifest_path.is_file():
        raise PackLoadError(f"Missing pack manifest: {manifest_path}")

    manifest_data = _read_yaml(manifest_path)
    try:
        config = PackConfig.model_validate(manifest_data)
    except ValidationError as exc:
        raise PackLoadError(f"Invalid pack.yaml at {manifest_path}: {exc}") from exc

    rules = _load_rules_dir(root / "rules", config)
    rules = _apply_verification_file(root / "verification.yaml", rules)
    programs = _load_programs_dir(root / "programs", config)
    prompts = _load_prompts_dir(root / "prompts")
    statutes = _load_statutes_dir(root / "statutes", config)

    return Pack(
        config=config,
        rules=rules,
        programs=programs,
        prompts=prompts,
        statutes=statutes,
    )
