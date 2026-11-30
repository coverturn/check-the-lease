"""Unit tests for pack schema validation and folder loading."""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from engine.packs import PackLoadError, load_pack

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK_DIR = REPO_ROOT / "packs" / "sample"


def _write_minimal_pack(root: Path) -> None:
    manifest = {
        "id": "test-pack",
        "name": "Test Pack",
        "contract_type": "residential lease",
        "jurisdictions": {"CA": "California"},
        "clause_types": ["deposit", "entry", "other"],
        "required_disclaimers": {"en": "Information only."},
        "output_languages": ["en"],
        "scoring": {
            "confidence_high_min": 0.8,
            "confidence_medium_min": 0.5,
            "low_confidence_escalate_below": 0.5,
            "base_confidence": 0.5,
            "retrieval_weight": 0.2,
            "citation_bonus": 0.15,
            "quote_bonus": 0.15,
            "severity_high_min": 0.75,
            "severity_medium_min": 0.4,
            "min_document_chars": 200,
        },
    }
    (root / "rules").mkdir(parents=True, exist_ok=True)
    (root / "pack.yaml").write_text(yaml.safe_dump(manifest), encoding="utf-8")
    rules = [
        {
            "id": "test-pack.CA.001",
            "text": "Deposit limit applies.",
            "citation": "Cal. Civ. Code § 1950.5",
            "clause_types": ["deposit"],
            "statute_refs": [],
            "applies_to": ["renter", "landlord"],
        }
    ]
    (root / "rules" / "CA.yaml").write_text(yaml.safe_dump(rules), encoding="utf-8")


def test_load_sample_pack_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PACK_PATH", str(SAMPLE_PACK_DIR))
    pack = load_pack()
    assert pack.config.id == "us-lease"
    assert pack.resolve_jurisdiction("CA") == "CA"
    assert pack.resolve_jurisdiction("California") == "CA"
    assert pack.resolve_jurisdiction("Narnia") is None
    assert len(pack.rules_for("CA")) == 11
    assert len(pack.programs_for("CA")) > 0
    assert {"plan", "extract", "analyse", "self_check", "output"} <= set(pack.prompts)


def test_load_pack_fails_when_env_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("PACK_PATH", raising=False)
    with pytest.raises(PackLoadError, match="PACK_PATH"):
        load_pack()


def test_load_pack_fails_on_missing_directory(tmp_path: Path) -> None:
    with pytest.raises(PackLoadError, match="does not exist"):
        load_pack(tmp_path / "missing")


def test_load_pack_fails_on_duplicate_rule_id(tmp_path: Path) -> None:
    _write_minimal_pack(tmp_path)
    rules = [
        {"id": "dup.1", "text": "Rule one.", "clause_types": ["deposit"]},
        {"id": "dup.1", "text": "Rule two.", "clause_types": ["entry"]},
    ]
    (tmp_path / "rules" / "CA.yaml").write_text(yaml.safe_dump(rules), encoding="utf-8")
    with pytest.raises(PackLoadError, match="Duplicate rule id"):
        load_pack(tmp_path)


def test_load_pack_fails_on_unknown_clause_type(tmp_path: Path) -> None:
    _write_minimal_pack(tmp_path)
    rules = [{"id": "test-pack.CA.001", "text": "Rule.", "clause_types": ["nonexistent"]}]
    (tmp_path / "rules" / "CA.yaml").write_text(yaml.safe_dump(rules), encoding="utf-8")
    with pytest.raises(PackLoadError, match="unknown clause_types"):
        load_pack(tmp_path)


def test_load_pack_fails_on_invalid_scoring_thresholds(tmp_path: Path) -> None:
    _write_minimal_pack(tmp_path)
    manifest = yaml.safe_load((tmp_path / "pack.yaml").read_text(encoding="utf-8"))
    manifest["scoring"]["confidence_high_min"] = 0.2
    manifest["scoring"]["confidence_medium_min"] = 0.8
    (tmp_path / "pack.yaml").write_text(yaml.safe_dump(manifest), encoding="utf-8")
    with pytest.raises(PackLoadError, match="Invalid pack.yaml"):
        load_pack(tmp_path)


def test_load_pack_fails_on_missing_declared_jurisdiction_file(tmp_path: Path) -> None:
    _write_minimal_pack(tmp_path)
    manifest = yaml.safe_load((tmp_path / "pack.yaml").read_text(encoding="utf-8"))
    manifest["jurisdictions"]["TX"] = "Texas"
    (tmp_path / "pack.yaml").write_text(yaml.safe_dump(manifest), encoding="utf-8")
    with pytest.raises(PackLoadError, match="missing from"):
        load_pack(tmp_path)
