"""Migrate worker/data/state-previews.json into the v2 rule pack format.

Writes the full 56-jurisdiction pack to ``packs/full/`` (gitignored) and the
California sample pack to ``packs/sample/`` (committed), plus a human-review
table at ``review/clause-types.csv``.
"""

from __future__ import annotations

import csv
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any

import yaml

# Allow running directly as ``python scripts/migrate_rules.py`` from repo root.
REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from engine.llm import GroqLLM, LLMClient, Message  # noqa: E402
from engine.packs import load_pack  # noqa: E402

PACK_ID = "us-lease"
PACK_NAME = "US Residential Lease"
CONTRACT_TYPE = "residential lease"
SAMPLE_JURISDICTION = "CA"

ALLOWED_CLAUSE_TYPES: list[str] = [
    "rent",
    "deposit",
    "fees",
    "term",
    "renewal",
    "termination",
    "entry",
    "repairs",
    "utilities",
    "pets",
    "disclosures",
    "retaliation",
    "eviction",
    "other",
]

REQUIRED_DISCLAIMERS: dict[str, str] = {
    "en": (
        "Check the Lease provides legal information, not legal advice. Laws vary by "
        "city and state and change over time. For advice about your specific situation, "
        "speak with a licensed housing attorney or local legal aid organisation."
    ),
    "es": (
        "Check the Lease ofrece información legal, no asesoramiento legal. Las leyes "
        "varían según la ciudad y el estado y pueden cambiar con el tiempo. Para recibir "
        "asesoramiento sobre su situación particular, consulte a un abogado de vivienda "
        "con licencia o a una organización local de asistencia legal."
    ),
}

DEFAULT_SCORING: dict[str, float | int] = {
    "confidence_high_min": 0.8,
    "confidence_medium_min": 0.5,
    "low_confidence_escalate_below": 0.5,
    "rule_match_weight": 0.3,
    "retrieval_weight": 0.3,
    "verified_weight": 0.4,
    "severity_high_min": 0.75,
    "severity_medium_min": 0.4,
    "min_document_chars": 200,
}

EXPECTED_RULES = 527
EXPECTED_JURISDICTIONS = 56
EXPECTED_CITED = 526

CLAUSE_TYPE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "clause_types": {
            "type": "array",
            "items": {"type": "string", "enum": ALLOWED_CLAUSE_TYPES},
        }
    },
    "required": ["clause_types"],
    "additionalProperties": False,
}


CLAUSE_TYPE_BATCH_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "results": {
            "type": "object",
            "additionalProperties": {
                "type": "array",
                "items": {"type": "string", "enum": ALLOWED_CLAUSE_TYPES},
            },
        }
    },
    "required": ["results"],
    "additionalProperties": False,
}


def load_cached_clause_types(csv_path: Path) -> dict[str, list[str]]:
    """Read previously proposed clause types from review/clause-types.csv if present."""
    if not csv_path.is_file():
        return {}
    cached: dict[str, list[str]] = {}
    allowed = set(ALLOWED_CLAUSE_TYPES)
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            rule_id = (row.get("rule_id") or "").strip()
            raw_types = (row.get("proposed_types") or "").strip()
            if not rule_id or not raw_types:
                continue
            parsed = [t.strip() for t in raw_types.split(",") if t.strip() in allowed]
            if parsed:
                cached[rule_id] = parsed
    return cached


def propose_clause_types(rule_text: str, llm: LLMClient) -> list[str]:
    """Ask the language model to classify a single rule into allowed clause types."""
    allowed_csv = ", ".join(ALLOWED_CLAUSE_TYPES)
    messages = [
        Message(
            role="system",
            content=(
                "You classify housing-law rules into one or more clause types from this "
                f"exact list: {allowed_csv}. Return JSON with a single key "
                "'clause_types' containing an array of matching types from that list only."
            ),
        ),
        Message(
            role="user",
            content=f"Rule text:\n<<<RULE>>>\n{rule_text}\n<<<END RULE>>>",
        ),
    ]
    response = llm.complete(messages, json_schema=CLAUSE_TYPE_SCHEMA)
    raw = response.text.strip()
    if raw.startswith("```"):
        raw = raw.strip("`").removeprefix("json").strip()
    data = json.loads(raw)
    allowed = set(ALLOWED_CLAUSE_TYPES)
    proposed = [
        ct for ct in data.get("clause_types", []) if isinstance(ct, str) and ct in allowed
    ]
    deduped = list(dict.fromkeys(proposed))
    return deduped or ["other"]


def propose_clause_types_batch(
    batch: list[tuple[str, str]],
    llm: LLMClient,
) -> dict[str, list[str]]:
    """Classify a batch of (rule_id, rule_text) pairs in one model call."""
    allowed_csv = ", ".join(ALLOWED_CLAUSE_TYPES)
    lines = [f"- {rule_id}: {rule_text}" for rule_id, rule_text in batch]
    messages = [
        Message(
            role="system",
            content=(
                "You classify US residential housing-law rules into one or more clause types "
                f"from this exact allowed list: {allowed_csv}. "
                "Return JSON with a single key 'results' mapping each rule_id to a non-empty "
                "array of 1 to 3 matching clause types from that exact list only."
            ),
        ),
        Message(
            role="user",
            content="Classify every rule below:\n" + "\n".join(lines),
        ),
    ]
    response = llm.complete(messages, json_schema=CLAUSE_TYPE_BATCH_SCHEMA)
    raw = response.text.strip()
    if raw.startswith("```"):
        raw = raw.strip("`").removeprefix("json").strip()
    data = json.loads(raw)
    raw_results = data.get("results") if isinstance(data, dict) else {}
    if not isinstance(raw_results, dict):
        raw_results = {}

    allowed = set(ALLOWED_CLAUSE_TYPES)
    classified: dict[str, list[str]] = {}
    for rule_id, _rule_text in batch:
        items = raw_results.get(rule_id)
        if isinstance(items, list):
            valid = list(
                dict.fromkeys(
                    ct for ct in items if isinstance(ct, str) and ct in allowed
                )
            )
            if valid:
                classified[rule_id] = valid
    return classified


def write_yaml(path: Path, data: Any) -> None:
    """Write YAML with stable key order and readable unicode."""
    path.parent.mkdir(parents=True, exist_ok=True)
    rendered = yaml.safe_dump(
        data,
        allow_unicode=True,
        sort_keys=False,
        width=100,
    )
    path.write_text(rendered, encoding="utf-8")


def write_review_csv(csv_path: Path, rows: list[tuple[str, str, list[str]]]) -> None:
    """Write review/clause-types.csv for human verification."""
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["rule_id", "text", "proposed_types"])
        for rule_id, text, clause_types in rows:
            writer.writerow([rule_id, text, ", ".join(clause_types)])


def build_manifest(jurisdictions: dict[str, str]) -> dict[str, Any]:
    """Construct the pack.yaml manifest dictionary."""
    return {
        "id": PACK_ID,
        "name": PACK_NAME,
        "contract_type": CONTRACT_TYPE,
        "jurisdictions": jurisdictions,
        "clause_types": list(ALLOWED_CLAUSE_TYPES),
        "required_disclaimers": dict(REQUIRED_DISCLAIMERS),
        "output_languages": ["en", "es"],
        "scoring": dict(DEFAULT_SCORING),
    }


def _sync_prompts(sample_dir: Path, full_dir: Path) -> None:
    """Copy committed sample prompts into packs/full/prompts/ if present."""
    src_prompts = sample_dir / "prompts"
    if not src_prompts.is_dir():
        return
    dst_prompts = full_dir / "prompts"
    dst_prompts.mkdir(parents=True, exist_ok=True)
    for md_file in sorted(src_prompts.glob("*.md")):
        shutil.copy2(md_file, dst_prompts / md_file.name)


REQUIRED_CORRECTION_FIELDS = ("field", "old_value", "new_value", "reason", "evidence", "date")


def load_corrections(corrections_path: Path) -> dict[str, list[dict[str, Any]]]:
    """Load and validate packs/corrections.yaml keyed by rule ID."""
    if not corrections_path.is_file():
        return {}
    raw = yaml.safe_load(corrections_path.read_text(encoding="utf-8"))
    if raw is None:
        return {}
    if not isinstance(raw, dict) or not isinstance(raw.get("corrections"), dict):
        raise ValueError(f"Invalid corrections file format in {corrections_path}")

    corrections: dict[str, list[dict[str, Any]]] = {}
    for rule_id, entries in raw["corrections"].items():
        if not isinstance(entries, list) or not entries:
            raise ValueError(f"Corrections for '{rule_id}' must be a non-empty list")
        for idx, entry in enumerate(entries):
            if not isinstance(entry, dict):
                raise ValueError(f"Correction {rule_id}[{idx}] must be a mapping")
            missing = [
                k
                for k in REQUIRED_CORRECTION_FIELDS
                if k not in entry or (k != "old_value" and entry[k] in (None, ""))
            ]
            if missing:
                raise ValueError(
                    f"Correction {rule_id}[{idx}] missing required fields: {missing}"
                )
        corrections[str(rule_id)] = entries
    return corrections


def apply_corrections(
    rules_by_code: dict[str, list[dict[str, Any]]],
    corrections: dict[str, list[dict[str, Any]]],
) -> int:
    """Apply corrections in place, failing loudly if a rule ID or old_value does not match."""
    rules_by_id: dict[str, dict[str, Any]] = {
        str(rule["id"]): rule
        for rules in rules_by_code.values()
        for rule in rules
    }
    applied = 0
    for rule_id, entries in corrections.items():
        if rule_id not in rules_by_id:
            raise ValueError(f"Correction references unknown rule ID '{rule_id}'")
        rule = rules_by_id[rule_id]
        for entry in entries:
            field = str(entry["field"])
            if field not in rule:
                raise ValueError(f"Correction for '{rule_id}' references unknown field '{field}'")
            actual = rule[field]
            expected_old = entry["old_value"]
            if actual != expected_old:
                raise ValueError(
                    f"Correction mismatch for {rule_id}.{field}: "
                    f"expected old_value={expected_old!r}, found {actual!r}"
                )
            rule[field] = entry["new_value"]
            applied += 1
    return applied


def _load_existing_statute_refs(sample_dir: Path) -> dict[str, list[str]]:
    """Preserve any statute_refs already collected on sample rules."""
    rules_dir = sample_dir / "rules"
    if not rules_dir.is_dir():
        return {}
    refs_by_id: dict[str, list[str]] = {}
    for path in sorted(rules_dir.glob("*.yaml")):
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        if not isinstance(data, list):
            continue
        for item in data:
            if isinstance(item, dict) and item.get("id") and item.get("statute_refs"):
                refs_by_id[str(item["id"])] = list(item["statute_refs"])
    return refs_by_id


TEMPLATE_MIN_JURISDICTIONS = 5


def find_template_texts(states: dict[str, dict[str, Any]]) -> dict[str, list[str]]:
    """Return rule sentences repeated word for word across many jurisdictions.

    A sentence that appears unchanged in five or more jurisdictions was written
    once and copied, not read from each jurisdiction's law. Such rules are
    marked ``template: true`` so the verification pass can take them first.
    Maps each template sentence to the sorted jurisdiction codes that use it.
    """
    where: dict[str, set[str]] = {}
    for code, entry in states.items():
        for right in entry.get("rights", []):
            where.setdefault(right["text"].strip(), set()).add(code)
    return {
        text: sorted(codes)
        for text, codes in where.items()
        if len(codes) >= TEMPLATE_MIN_JURISDICTIONS
    }


def write_template_report(path: Path, templates: dict[str, list[str]], total_rules: int) -> None:
    """Write a plain report of the template sentences and where they are used."""
    covered = sum(len(codes) for codes in templates.values())
    lines = [
        "# Template rules",
        "",
        "Generated by `scripts/migrate_rules.py`. Do not edit by hand.",
        "",
        f"{covered} of the {total_rules} rules are sentences repeated word for word in "
        f"{TEMPLATE_MIN_JURISDICTIONS} or more jurisdictions. {len(templates)} sentences "
        "account for them. They were written once and copied, so each one must be "
        "checked against each jurisdiction's own law before it is trusted there.",
        "",
        "| Jurisdictions | Sentence | Where |",
        "|---:|---|---|",
    ]
    for text, codes in sorted(templates.items(), key=lambda item: (-len(item[1]), item[0])):
        lines.append(f"| {len(codes)} | {text.replace('|', '/')} | {', '.join(codes)} |")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def migrate(
    *,
    source_path: Path = REPO_ROOT / "worker" / "data" / "state-previews.json",
    full_dir: Path = REPO_ROOT / "packs" / "full",
    sample_dir: Path = REPO_ROOT / "packs" / "sample",
    review_csv: Path = REPO_ROOT / "review" / "clause-types.csv",
    corrections_path: Path = REPO_ROOT / "packs" / "corrections.yaml",
    llm: LLMClient | None = None,
    batch_size: int = 1,
    template_report_path: Path | None = REPO_ROOT / "docs" / "template-rules.md",
) -> tuple[int, int, int]:
    """Convert state-previews.json into packs/full and packs/sample.

    Returns ``(total_rules, total_jurisdictions, cited_rules)``.
    """
    raw_data = json.loads(source_path.read_text(encoding="utf-8"))
    states: dict[str, dict[str, Any]] = raw_data["states"]

    template_texts = find_template_texts(states)
    cached_types = load_cached_clause_types(review_csv)
    existing_statute_refs = _load_existing_statute_refs(full_dir)
    existing_statute_refs.update(_load_existing_statute_refs(sample_dir))
    active_llm = llm
    if active_llm is None and os.environ.get("GROQ_API_KEY", "").strip():
        active_llm = GroqLLM()

    if active_llm is None and not cached_types:
        print(
            "Note: GROQ_API_KEY is not set; leaving clause_types empty in migration output.",
            file=sys.stderr,
        )

    # Pre-classify any uncached rules in batches when batch_size > 1.
    all_rule_pairs: list[tuple[str, str]] = [
        (f"{PACK_ID}.{code}.{idx:03d}", right["text"])
        for code, entry in states.items()
        for idx, right in enumerate(entry.get("rights", []), start=1)
    ]
    if active_llm is not None and batch_size > 1:
        pending = [pair for pair in all_rule_pairs if pair[0] not in cached_types]
        for start in range(0, len(pending), batch_size):
            chunk = pending[start : start + batch_size]
            batch_result = propose_clause_types_batch(chunk, active_llm)
            cached_types.update(batch_result)
            # Fall back to single-rule classification for any item missed in batch output.
            for rule_id, rule_text in chunk:
                if rule_id not in cached_types:
                    cached_types[rule_id] = propose_clause_types(rule_text, active_llm)
            # Checkpoint cache after every batch so progress survives interruptions.
            checkpoint_rows = [
                (rid, rtext, cached_types.get(rid, [])) for rid, rtext in all_rule_pairs
            ]
            write_review_csv(review_csv, checkpoint_rows)

    jurisdictions: dict[str, str] = {}
    rules_by_code: dict[str, list[dict[str, Any]]] = {}
    programs_by_code: dict[str, list[dict[str, Any]]] = {}
    review_rows: list[tuple[str, str, list[str]]] = []

    for code, entry in states.items():
        jurisdictions[code] = entry["name"]
        migrated_rules: list[dict[str, Any]] = []
        for idx, right in enumerate(entry.get("rights", []), start=1):
            rule_id = f"{PACK_ID}.{code}.{idx:03d}"
            text = right["text"]
            citation = right.get("citation")

            if rule_id in cached_types:
                clause_types = cached_types[rule_id]
            elif active_llm is not None:
                clause_types = propose_clause_types(text, active_llm)
                cached_types[rule_id] = clause_types
            else:
                clause_types = []

            rule_entry: dict[str, Any] = {
                "id": rule_id,
                "text": text,
                "citation": citation,
                "clause_types": clause_types,
                "statute_refs": existing_statute_refs.get(rule_id, []),
                "applies_to": ["renter", "landlord"],
                "retired": False,
                "superseded_by": None,
                "template": text.strip() in template_texts,
            }
            migrated_rules.append(rule_entry)
            review_rows.append((rule_id, text, clause_types))

        rules_by_code[code] = migrated_rules
        programs_by_code[code] = list(entry.get("programs", []))

    corrections = load_corrections(corrections_path)
    if corrections:
        apply_corrections(rules_by_code, corrections)

    # Write full pack (all jurisdictions).
    write_yaml(full_dir / "pack.yaml", build_manifest(jurisdictions))
    for code, rules in rules_by_code.items():
        write_yaml(full_dir / "rules" / f"{code}.yaml", rules)
    for code, programs in programs_by_code.items():
        if programs:
            write_yaml(full_dir / "programs" / f"{code}.yaml", programs)

    # Write sample pack (California only).
    if SAMPLE_JURISDICTION not in jurisdictions:
        raise ValueError(f"Sample jurisdiction '{SAMPLE_JURISDICTION}' not found in source")
    sample_jurisdictions = {SAMPLE_JURISDICTION: jurisdictions[SAMPLE_JURISDICTION]}
    write_yaml(sample_dir / "pack.yaml", build_manifest(sample_jurisdictions))
    write_yaml(
        sample_dir / "rules" / f"{SAMPLE_JURISDICTION}.yaml",
        rules_by_code[SAMPLE_JURISDICTION],
    )
    if programs_by_code[SAMPLE_JURISDICTION]:
        write_yaml(
            sample_dir / "programs" / f"{SAMPLE_JURISDICTION}.yaml",
            programs_by_code[SAMPLE_JURISDICTION],
        )

    _sync_prompts(sample_dir, full_dir)
    write_review_csv(review_csv, review_rows)
    if template_report_path is not None:
        write_template_report(template_report_path, template_texts, len(all_rule_pairs))

    # Validate both generated packs with the engine loader and verify exact counts.
    full_pack = load_pack(full_dir)
    load_pack(sample_dir)

    total_jurisdictions = len(full_pack.rules)
    all_rules = [rule for rules in full_pack.rules.values() for rule in rules]
    total_rules = len(all_rules)
    cited_rules = sum(1 for rule in all_rules if rule.citation)

    print(
        f"{total_rules} rules, {total_jurisdictions} jurisdictions, "
        f"{cited_rules} with a citation"
    )

    assert total_rules == EXPECTED_RULES, (
        f"Expected {EXPECTED_RULES} rules, got {total_rules}"
    )
    assert total_jurisdictions == EXPECTED_JURISDICTIONS, (
        f"Expected {EXPECTED_JURISDICTIONS} jurisdictions, got {total_jurisdictions}"
    )
    assert cited_rules == EXPECTED_CITED, (
        f"Expected {EXPECTED_CITED} cited rules, got {cited_rules}"
    )

    return total_rules, total_jurisdictions, cited_rules


def main() -> int:
    """CLI entrypoint for scripts/migrate_rules.py."""
    try:
        migrate(batch_size=20)
    except Exception as exc:
        print(f"Migration failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
