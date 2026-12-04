"""Strict JSON Schema validator for exported per-place rule files and ``coverage.json``.

Loads the shared contracts directly from ``docs/schemas/place-rules.schema.json`` and
``docs/schemas/coverage.schema.json`` with zero external dependencies so export
self-validation works identically locally, in CI, and in Docker images.
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMAS_DIR = REPO_ROOT / "docs" / "schemas"
PLACE_RULES_SCHEMA_PATH = SCHEMAS_DIR / "place-rules.schema.json"
COVERAGE_SCHEMA_PATH = SCHEMAS_DIR / "coverage.schema.json"


class ExportSchemaValidationError(ValueError):
    """Raised when an exported JSON document violates its JSON Schema contract."""


@lru_cache(maxsize=8)
def load_json_schema(schema_path: Path) -> dict[str, Any]:
    """Read and parse a JSON Schema file from disk."""
    if not schema_path.is_file():
        raise ExportSchemaValidationError(f"JSON Schema file not found: {schema_path}")
    data = json.loads(schema_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ExportSchemaValidationError(f"JSON Schema root must be an object: {schema_path}")
    return data


def _resolve_ref(ref: str, root_schema: dict[str, Any]) -> dict[str, Any]:
    if not ref.startswith("#/"):
        raise ExportSchemaValidationError(f"Unsupported external $ref: {ref}")
    node: Any = root_schema
    for part in ref[2:].split("/"):
        key = part.replace("~1", "/").replace("~0", "~")
        if not isinstance(node, dict) or key not in node:
            raise ExportSchemaValidationError(f"Unresolvable JSON Schema $ref: {ref}")
        node = node[key]
    if not isinstance(node, dict):
        raise ExportSchemaValidationError(f"$ref target is not a schema object: {ref}")
    return node


def _matches_type(value: Any, expected: str) -> bool:
    if expected == "null":
        return value is None
    if expected == "boolean":
        return isinstance(value, bool)
    if expected == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if expected == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    if expected == "string":
        return isinstance(value, str)
    if expected == "array":
        return isinstance(value, list)
    if expected == "object":
        return isinstance(value, dict)
    return False


def _validate_node(
    instance: Any,
    schema: dict[str, Any],
    root_schema: dict[str, Any],
    path: str,
    errors: list[str],
) -> None:
    if "$ref" in schema:
        target = _resolve_ref(str(schema["$ref"]), root_schema)
        _validate_node(instance, target, root_schema, path, errors)
        return

    expected_type = schema.get("type")
    if expected_type is not None:
        allowed_types = [expected_type] if isinstance(expected_type, str) else list(expected_type)
        if not any(_matches_type(instance, t) for t in allowed_types):
            errors.append(
                f"{path}: expected type {allowed_types}, got {type(instance).__name__}"
            )
            return

    if "enum" in schema and instance not in schema["enum"]:
        errors.append(f"{path}: value {instance!r} not in enum {schema['enum']}")

    if isinstance(instance, str):
        min_len = schema.get("minLength")
        if isinstance(min_len, int) and len(instance) < min_len:
            errors.append(f"{path}: string length {len(instance)} < minLength {min_len}")
        pattern = schema.get("pattern")
        if isinstance(pattern, str) and re.search(pattern, instance) is None:
            errors.append(f"{path}: string {instance!r} does not match pattern {pattern!r}")

    if isinstance(instance, (int, float)) and not isinstance(instance, bool):
        minimum = schema.get("minimum")
        if isinstance(minimum, (int, float)) and instance < minimum:
            errors.append(f"{path}: value {instance} < minimum {minimum}")

    if isinstance(instance, dict):
        required = schema.get("required") or []
        for req_key in required:
            if req_key not in instance:
                errors.append(f"{path}: missing required property {req_key!r}")

        properties = schema.get("properties") or {}
        additional = schema.get("additionalProperties", True)
        for key, val in instance.items():
            child_path = f"{path}.{key}"
            if key in properties:
                _validate_node(val, properties[key], root_schema, child_path, errors)
            elif additional is False:
                errors.append(f"{path}: unexpected additional property {key!r}")
            elif isinstance(additional, dict):
                _validate_node(val, additional, root_schema, child_path, errors)

    if isinstance(instance, list):
        item_schema = schema.get("items")
        if isinstance(item_schema, dict):
            for idx, elem in enumerate(instance):
                _validate_node(elem, item_schema, root_schema, f"{path}[{idx}]", errors)


def validate_against_schema(instance: Any, schema_path: Path) -> None:
    """Validate ``instance`` against ``schema_path``; raise loudly on any violation."""
    schema = load_json_schema(schema_path)
    errors: list[str] = []
    _validate_node(instance, schema, schema, "$", errors)
    if errors:
        joined = "; ".join(errors[:10])
        more = f" (+{len(errors) - 10} more)" if len(errors) > 10 else ""
        raise ExportSchemaValidationError(
            f"Export failed JSON Schema validation ({schema_path.name}): {joined}{more}"
        )


def validate_place_rules_json(data: dict[str, Any]) -> None:
    """Validate a per-place rules export dictionary against ``place-rules.schema.json``."""
    validate_against_schema(data, PLACE_RULES_SCHEMA_PATH)


def validate_coverage_json(data: dict[str, Any]) -> None:
    """Validate a ``coverage.json`` export dictionary against ``coverage.schema.json``."""
    validate_against_schema(data, COVERAGE_SCHEMA_PATH)
