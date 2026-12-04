"""Offline tests for the FastAPI endpoints and CLI scan command."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from engine.app import create_app
from engine.cli import run_cli
from engine.llm import FakeLLM, LLMProviderError, LLMRateLimitError
from engine.packs import load_pack
from engine.pipeline import quote_appears_in_lease

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")
SAMPLE_LEASE_PATH = REPO_ROOT / "frontend" / "public" / "sample-lease.pdf"

DEPOSIT_QUOTE = (
    "Upon execution of this Lease, Tenant shall deposit with Landlord the sum of "
    "NINE THOUSAND SIX HUNDRED DOLLARS ($9,600.00)"
)


def _happy_fake_llm() -> FakeLLM:
    return FakeLLM(
        [
            {
                "is_target_contract": True,
                "detected_contract_type": "residential lease",
                "detected_jurisdiction": "CA",
                "clause_types": ["deposit"],
                "suspected_prompt_injection": False,
            },
            {
                "clauses": [
                    {
                        "clause_type": "deposit",
                        "label": "Security Deposit",
                        "value": "$9,600 (3 months' rent)",
                        "original_quote": DEPOSIT_QUOTE,
                    }
                ]
            },
            {
                "findings": [
                    {
                        "rule_id": "us-lease.CA.006",
                        "title": "Security deposit exceeds California limit",
                        "explanation": "This clause may exceed state deposit limits.",
                        "citation": "Cal. Civ. Code § 1950.5",
                        "severity_signal": 0.9,
                    }
                ]
            },
            {"supported": True, "reason": "Quote specifies $9,600 deposit."},
            {
                "summary": "This lease contains a high security deposit to review.",
                "missing_protections": {"renter": [], "landlord": []},
                "questions": ["Consider asking about the security deposit limit."],
                "parent_considerations": None,
            },
        ]
    )


def test_healthz_returns_ok() -> None:
    client = TestClient(create_app(pack=SAMPLE_PACK, llm=_happy_fake_llm()))
    res = client.get("/healthz")
    assert res.status_code == 200
    assert res.json() == {"ok": True}


def test_post_scans_happy_path_with_form_fields() -> None:
    client = TestClient(create_app(pack=SAMPLE_PACK, llm=_happy_fake_llm()))
    res = client.post(
        "/v1/scans",
        files={"file": ("sample-lease.pdf", SAMPLE_LEASE_PATH.read_bytes(), "application/pdf")},
        data={"state": "CA", "perspective": "renter", "stage": "before", "language": "en"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["summary"]
    assert len(body["potential_issues"]) == 1
    assert body["rule_ids"] == ["us-lease.CA.006"]
    assert body["escalated"] is True


def test_post_scans_missing_file_returns_400_with_code() -> None:
    client = TestClient(create_app(pack=SAMPLE_PACK, llm=_happy_fake_llm()))
    res = client.post("/v1/scans", data={"state": "CA"})
    assert res.status_code == 400
    body = res.json()
    assert body["code"] == "MISSING_FILE"
    assert "error" in body


def test_post_scans_invalid_intake_returns_400() -> None:
    client = TestClient(create_app(pack=SAMPLE_PACK, llm=_happy_fake_llm()))
    res = client.post(
        "/v1/scans",
        files={"file": ("lease.txt", SAMPLE_LEASE_PATH.read_bytes(), "text/plain")},
        data={"state": "CA", "stage": "someday"},
    )
    assert res.status_code == 400
    assert res.json()["code"] == "INVALID_INTAKE"


def test_post_scans_hides_provider_error_details() -> None:
    failing_llm = FakeLLM(
        [
            LLMProviderError(
                "Model provider returned HTTP 401",
                status_code=401,
                detail="Invalid API Key sk-top-secret-123",
            )
        ]
    )
    client = TestClient(create_app(pack=SAMPLE_PACK, llm=failing_llm))
    res = client.post(
        "/v1/scans",
        files={"file": ("lease.txt", SAMPLE_LEASE_PATH.read_bytes(), "text/plain")},
        data={"state": "CA"},
    )
    assert res.status_code == 502
    text = res.text
    assert res.json()["code"] == "PROVIDER_UNAVAILABLE"
    assert "sk-top-secret-123" not in text
    assert "401" not in text
    assert "Traceback" not in text


def test_post_scans_maps_rate_limit_to_429() -> None:
    rate_limited_llm = FakeLLM([LLMRateLimitError("429 from groq")])
    client = TestClient(create_app(pack=SAMPLE_PACK, llm=rate_limited_llm))
    res = client.post(
        "/v1/scans",
        files={"file": ("lease.txt", SAMPLE_LEASE_PATH.read_bytes(), "text/plain")},
        data={"state": "CA"},
    )
    assert res.status_code == 429
    assert res.headers.get("retry-after") == "60"
    assert res.json()["code"] == "RATE_LIMITED"


def test_cli_scan_prints_valid_json_with_verified_quotes(
    capsys: pytest.CaptureFixture[str],
    tmp_path: Path,
) -> None:
    metrics_file = tmp_path / "metrics.json"
    exit_code = run_cli(
        [
            "scan",
            str(SAMPLE_LEASE_PATH),
            "--state",
            "CA",
            "--metrics-out",
            str(metrics_file),
        ],
        pack=SAMPLE_PACK,
        llm=_happy_fake_llm(),
    )
    assert exit_code == 0
    captured = capsys.readouterr()
    payload = json.loads(captured.out)
    assert "Scan summary:" in captured.err
    assert len(payload["potential_issues"]) >= 1
    lease_text = SAMPLE_LEASE_PATH.read_text(encoding="utf-8")
    for issue in payload["potential_issues"]:
        assert quote_appears_in_lease(issue["original_quote"], lease_text)
    for term in payload["key_terms"]:
        if term.get("original_quote"):
            assert quote_appears_in_lease(term["original_quote"], lease_text)

    metrics = json.loads(metrics_file.read_text(encoding="utf-8"))
    assert metrics["total_model_calls"] == 5
    assert "NINE THOUSAND SIX HUNDRED" not in metrics_file.read_text(encoding="utf-8")
