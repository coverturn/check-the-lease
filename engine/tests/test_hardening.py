"""Tests for the hardening pass on the HTTP layer (audit finding 2 and the cloud review notes).

Each test reproduces the weakness first described by the reviewer and fails on
the code as it stood before the fix.
"""

from __future__ import annotations

import asyncio
import threading
import time
from pathlib import Path
from typing import Any

import httpx
import uvicorn
from fastapi.testclient import TestClient
from starlette.requests import Request

from engine.app import create_app
from engine.app.security import (
    MAX_ASK_REQUEST_BYTES,
    BodySizeLimitMiddleware,
    IPRateLimiter,
    extract_client_ip,
)
from engine.db.spend import InMemorySpendTracker, SpendTracker
from engine.llm import FakeLLM
from engine.packs import load_pack

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")
SAMPLE_LEASE_BYTES = (REPO_ROOT / "frontend" / "public" / "sample-lease.pdf").read_bytes()


def _plan_only_llm(delay_seconds: float = 0.0, started: threading.Event | None = None) -> FakeLLM:
    """A fake model that says the document is not a lease, so a scan ends after one call."""

    def handler(messages: list[object], schema: dict[str, object] | None) -> dict[str, object]:
        if started is not None:
            started.set()
        if delay_seconds:
            time.sleep(delay_seconds)
        return {
            "is_target_contract": False,
            "detected_contract_type": "other",
            "detected_jurisdiction": "CA",
            "clause_types": [],
            "suspected_prompt_injection": False,
        }

    return FakeLLM(handler=handler)


def _scan(client: TestClient, **headers: str) -> Any:
    return client.post(
        "/v1/scans",
        files={"file": ("lease.pdf", SAMPLE_LEASE_BYTES, "application/pdf")},
        data={"state": "CA"},
        headers=headers,
    )


def _request_with_headers(headers: dict[str, str], peer: str = "10.0.0.9") -> Request:
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/v1/ask",
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        "client": (peer, 1234),
        "query_string": b"",
    }
    return Request(scope)


class _LiveServer:
    """Run the app under a real single-loop server, as it runs in production.

    The in-process test client gives every request its own event loop, so it
    cannot show one request blocking another. A real server can.
    """

    def __init__(self, app: Any) -> None:
        config = uvicorn.Config(app, host="127.0.0.1", port=0, log_level="error")
        self.server = uvicorn.Server(config)
        self.thread = threading.Thread(target=self.server.run, daemon=True)

    def __enter__(self) -> str:
        self.thread.start()
        deadline = time.time() + 10
        while not self.server.started and time.time() < deadline:
            time.sleep(0.02)
        assert self.server.started, "test server did not start"
        port = self.server.servers[0].sockets[0].getsockname()[1]
        return f"http://127.0.0.1:{port}"

    def __exit__(self, *_exc: object) -> None:
        self.server.should_exit = True
        self.thread.join(timeout=10)


class TestScanDoesNotBlockTheServer:
    def test_health_answers_while_a_scan_is_running(self) -> None:
        started = threading.Event()
        app = create_app(pack=SAMPLE_PACK, llm=_plan_only_llm(2.0, started))
        outcome: dict[str, Any] = {}

        with _LiveServer(app) as base_url:

            def run_scan() -> None:
                outcome["status"] = httpx.post(
                    f"{base_url}/v1/scans",
                    files={"file": ("lease.pdf", SAMPLE_LEASE_BYTES, "application/pdf")},
                    data={"state": "CA"},
                    timeout=20,
                ).status_code

            worker = threading.Thread(target=run_scan)
            worker.start()
            assert started.wait(timeout=10), "the scan never reached the model"

            t0 = time.perf_counter()
            res = httpx.get(f"{base_url}/health", timeout=10)
            elapsed = time.perf_counter() - t0
            worker.join(timeout=20)

        assert res.status_code == 200
        assert elapsed < 1.0, f"/health waited {elapsed:.2f}s behind a running scan"
        assert "status" in outcome

    def test_scans_beyond_the_slot_limit_are_turned_away(self) -> None:
        started = threading.Event()
        app = create_app(
            pack=SAMPLE_PACK,
            llm=_plan_only_llm(1.5, started),
            max_concurrent_scans=1,
            rate_limiter=IPRateLimiter(max_requests=100),
        )
        client = TestClient(app)
        worker = threading.Thread(target=lambda: _scan(client))
        worker.start()
        assert started.wait(timeout=5)

        res = _scan(client)
        worker.join(timeout=10)

        assert res.status_code == 429
        assert res.json()["code"] == "SERVER_BUSY"


class TestClientAddressCannotBeFaked:
    def test_leftmost_forwarded_entry_is_ignored(self) -> None:
        request = _request_with_headers({"X-Forwarded-For": "1.2.3.4, 203.0.113.7"})
        assert extract_client_ip(request) == "203.0.113.7"

    def test_rotating_a_fake_address_does_not_reset_the_limit(self) -> None:
        limiter = IPRateLimiter(max_requests=2, window_seconds=60)
        app = create_app(pack=SAMPLE_PACK, llm=_plan_only_llm(), rate_limiter=limiter)
        client = TestClient(app)
        codes = [
            client.post(
                "/v1/ask",
                json={"state": "CA", "question": "How much notice before entry?"},
                headers={"X-Forwarded-For": f"198.51.100.{i}, 203.0.113.7"},
            ).status_code
            for i in range(4)
        ]
        assert codes[2:] == [429, 429]

    def test_trusted_proxy_header_is_used_when_configured(self, monkeypatch: Any) -> None:
        monkeypatch.setenv("TRUSTED_CLIENT_IP_HEADER", "X-Client-IP")
        request = _request_with_headers(
            {"X-Client-IP": "192.0.2.55", "X-Forwarded-For": "1.2.3.4, 203.0.113.7"}
        )
        assert extract_client_ip(request) == "192.0.2.55"


class TestLimiterMemoryIsBounded:
    def test_a_flood_of_addresses_cannot_grow_memory_without_limit(self) -> None:
        limiter = IPRateLimiter(max_requests=5, window_seconds=60, max_tracked_clients=100)
        for i in range(5_000):
            limiter.allow(f"10.{i // 250}.{i % 250}.1")
        assert limiter.tracked_clients() <= 100

    def test_idle_clients_are_dropped_first(self) -> None:
        now = [0.0]
        limiter = IPRateLimiter(
            max_requests=5, window_seconds=60, max_tracked_clients=2, clock=lambda: now[0]
        )
        limiter.allow("old")
        now[0] = 120.0
        limiter.allow("recent")
        limiter.allow("new")
        assert limiter.tracked_clients() == 2


class TestScansAndQuestionsHaveSeparateLimits:
    def test_questions_do_not_use_up_the_scan_allowance(self) -> None:
        app = create_app(
            pack=SAMPLE_PACK,
            llm=_plan_only_llm(),
            rate_limiter=IPRateLimiter(max_requests=1),
            scan_rate_limiter=IPRateLimiter(max_requests=1),
        )
        client = TestClient(app)
        ask = client.post("/v1/ask", json={"state": "CA", "question": "How much notice?"})
        assert ask.status_code != 429
        assert _scan(client).status_code != 429
        assert _scan(client).status_code == 429


class _BrokenTracker(SpendTracker):
    def get_today_spend_usd(self) -> float:
        raise RuntimeError("database is down")

    def record_usage(self, **_kwargs: Any) -> None:  # type: ignore[override]
        raise RuntimeError("database is down")


class TestSpendCapFailsClosedWhenDeployed:
    def test_database_down_refuses_work_when_deployed(self) -> None:
        app = create_app(
            pack=SAMPLE_PACK,
            llm=_plan_only_llm(),
            spend_tracker=_BrokenTracker(),
            daily_spend_cap_usd=5.0,
            fail_closed_spend=True,
        )
        res = _scan(TestClient(app))
        assert res.status_code == 503
        assert res.json()["code"] == "SPEND_CAP_UNAVAILABLE"

    def test_database_down_is_tolerated_in_local_development(self) -> None:
        app = create_app(
            pack=SAMPLE_PACK,
            llm=_plan_only_llm(),
            spend_tracker=_BrokenTracker(),
            daily_spend_cap_usd=5.0,
            fail_closed_spend=False,
        )
        assert _scan(TestClient(app)).status_code != 503

    def test_cap_still_blocks_when_reached(self) -> None:
        app = create_app(
            pack=SAMPLE_PACK,
            llm=_plan_only_llm(),
            spend_tracker=InMemorySpendTracker(initial_spend_usd=9.0),
            daily_spend_cap_usd=5.0,
            fail_closed_spend=True,
        )
        res = _scan(TestClient(app))
        assert res.status_code == 429
        assert res.json()["code"] == "DAILY_SPEND_CAP_REACHED"


class TestBodyIsCountedNotTrusted:
    def test_oversized_body_without_content_length_stops_being_read(self) -> None:
        """Drive the middleware directly so the number of chunks read can be counted."""
        chunk = b"x" * (MAX_ASK_REQUEST_BYTES // 4)
        total_chunks = 400
        pulled = {"chunks": 0}
        sent: list[dict[str, Any]] = []

        async def receive() -> dict[str, Any]:
            pulled["chunks"] += 1
            return {
                "type": "http.request",
                "body": chunk,
                "more_body": pulled["chunks"] < total_chunks,
            }

        async def send(message: dict[str, Any]) -> None:
            sent.append(message)

        async def greedy_app(scope: Any, inner_receive: Any, inner_send: Any) -> None:
            while True:
                message = await inner_receive()
                if message["type"] != "http.request" or not message.get("more_body"):
                    break
            await inner_send({"type": "http.response.start", "status": 200, "headers": []})
            await inner_send({"type": "http.response.body", "body": b"ok"})

        middleware = BodySizeLimitMiddleware(
            greedy_app, limits={"/v1/ask": MAX_ASK_REQUEST_BYTES}, default_limit=1
        )
        scope = {"type": "http", "method": "POST", "path": "/v1/ask", "headers": []}
        asyncio.run(middleware(scope, receive, send))

        assert sent[0]["status"] == 413
        assert pulled["chunks"] <= 6, f"read {pulled['chunks']} chunks of an oversized body"

    def test_oversized_body_without_content_length_is_rejected_end_to_end(self) -> None:
        app = create_app(pack=SAMPLE_PACK, llm=_plan_only_llm())

        def chunks() -> Any:
            for _ in range(8):
                yield b"x" * (MAX_ASK_REQUEST_BYTES // 4)

        res = TestClient(app).post(
            "/v1/ask", content=chunks(), headers={"Content-Type": "application/json"}
        )
        assert res.status_code == 413
        assert res.json()["code"] == "REQUEST_TOO_LARGE"

    def test_normal_requests_still_pass(self) -> None:
        app = create_app(pack=SAMPLE_PACK, llm=_plan_only_llm())
        res = TestClient(app).post("/v1/ask", json={"state": "CA", "question": "Notice?"})
        assert res.status_code != 413
