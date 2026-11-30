"""Offline tests for X-Engine-Key auth, IP rate limits, daily spend cap, size limits, and CORS."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from engine.app import create_app
from engine.app.security import IPRateLimiter
from engine.db.spend import InMemorySpendTracker
from engine.llm import FakeLLM
from engine.packs import load_pack

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")
SAMPLE_LEASE_BYTES = (REPO_ROOT / "frontend" / "public" / "sample-lease.pdf").read_bytes()

DEPOSIT_QUOTE = (
    "Upon execution of this Lease, Tenant shall deposit with Landlord the sum of "
    "NINE THOUSAND SIX HUNDRED DOLLARS ($9,600.00)"
)


def _fast_fake_llm() -> FakeLLM:
    def handler(messages: list[object], schema: dict[str, object] | None) -> dict[str, object]:
        props = set((schema or {}).get("properties", {}))  # type: ignore[arg-type]
        if "is_target_contract" in props:
            return {
                "is_target_contract": True,
                "detected_contract_type": "residential lease",
                "detected_jurisdiction": "CA",
                "clause_types": ["deposit"],
                "suspected_prompt_injection": False,
            }
        if "clauses" in props:
            return {
                "clauses": [
                    {
                        "clause_type": "deposit",
                        "label": "Security Deposit",
                        "value": "$9,600",
                        "original_quote": DEPOSIT_QUOTE,
                    }
                ]
            }
        if "findings" in props:
            return {"findings": []}
        if "answer" in props:
            return {
                "answer": "State law generally caps deposits.",
                "citations": [],
                "answered": True,
            }
        return {
            "summary": "Summary.",
            "missing_protections": {"renter": [], "landlord": []},
            "questions": ["Question?"],
            "parent_considerations": None,
        }

    return FakeLLM(handler=handler)


def test_shared_key_enforced_on_v1_routes_while_healthz_stays_open() -> None:
    app = create_app(
        pack=SAMPLE_PACK,
        llm=_fast_fake_llm(),
        engine_key="top-secret-shared-key",
    )
    client = TestClient(app)

    # /healthz and /health stay open with no header.
    assert client.get("/healthz").status_code == 200
    assert client.get("/health").status_code == 200

    # Missing or wrong X-Engine-Key is refused on /v1/scans and /v1/ask.
    res_no_key = client.post("/v1/ask", json={"question": "Deposit limit?", "state": "CA"})
    assert res_no_key.status_code == 401
    assert res_no_key.json()["code"] == "UNAUTHORIZED"

    res_wrong = client.post(
        "/v1/ask",
        headers={"X-Engine-Key": "wrong-key"},
        json={"question": "Deposit limit?", "state": "CA"},
    )
    assert res_wrong.status_code == 401

    # Correct key succeeds.
    res_ok = client.post(
        "/v1/ask",
        headers={"X-Engine-Key": "top-secret-shared-key"},
        json={"question": "Deposit limit?", "state": "CA"},
    )
    assert res_ok.status_code == 200


def test_fail_closed_auth_rejects_when_key_missing_on_cloud_run() -> None:
    app = create_app(
        pack=SAMPLE_PACK,
        llm=_fast_fake_llm(),
        engine_key=None,
        fail_closed_auth=True,
    )
    client = TestClient(app)
    res = client.post("/v1/ask", json={"question": "Deposit?", "state": "CA"})
    assert res.status_code == 401


def test_per_ip_rate_limit_blocks_excess_requests() -> None:
    limiter = IPRateLimiter(max_requests=2, window_seconds=60.0)
    app = create_app(pack=SAMPLE_PACK, llm=_fast_fake_llm(), rate_limiter=limiter)
    client = TestClient(app)

    for _ in range(2):
        r = client.post(
            "/v1/ask",
            headers={"X-Forwarded-For": "203.0.113.10"},
            json={"question": "Deposit limit?", "state": "CA"},
        )
        assert r.status_code == 200

    blocked = client.post(
        "/v1/ask",
        headers={"X-Forwarded-For": "203.0.113.10"},
        json={"question": "Deposit limit?", "state": "CA"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "RATE_LIMITED"
    assert blocked.headers.get("retry-after") == "60"

    # A different IP still gets through.
    other_ip = client.post(
        "/v1/ask",
        headers={"X-Forwarded-For": "203.0.113.11"},
        json={"question": "Deposit limit?", "state": "CA"},
    )
    assert other_ip.status_code == 200


def test_daily_spend_cap_returns_busy_error_when_reached() -> None:
    tracker = InMemorySpendTracker(initial_spend_usd=5.00)
    app = create_app(
        pack=SAMPLE_PACK,
        llm=_fast_fake_llm(),
        spend_tracker=tracker,
        daily_spend_cap_usd=5.00,
    )
    client = TestClient(app)

    res = client.post(
        "/v1/scans",
        files={"file": ("lease.txt", SAMPLE_LEASE_BYTES, "text/plain")},
        data={"state": "CA"},
    )
    assert res.status_code == 429
    assert res.json()["code"] == "DAILY_SPEND_CAP_REACHED"
    assert "busy" in res.json()["error"].lower()


def test_request_size_limit_and_closed_cors_by_default() -> None:
    app = create_app(pack=SAMPLE_PACK, llm=_fast_fake_llm())
    client = TestClient(app)

    # CORS closed by default: no Access-Control-Allow-Origin header returned.
    res = client.get("/healthz", headers={"Origin": "https://evil.example.com"})
    assert res.status_code == 200
    assert "access-control-allow-origin" not in res.headers

    # Oversized /v1/ask payload rejected with 413.
    huge_payload = "x" * (300 * 1024)
    res_big = client.post(
        "/v1/ask",
        content=huge_payload,
        headers={"Content-Type": "application/json"},
    )
    assert res_big.status_code == 413
    assert res_big.json()["code"] == "REQUEST_TOO_LARGE"
