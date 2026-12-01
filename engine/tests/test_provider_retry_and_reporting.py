"""Tests for GroqLLM single provider-error retry with backoff and eval provider-error reporting."""

from __future__ import annotations

from pathlib import Path

import httpx
import pytest

from engine.llm.base import LLMClient, LLMProviderError, LLMResponse, Message
from engine.llm.groq import GroqLLM
from engine.packs import load_pack
from evals.run import run_suite
from evals.scoring import render_markdown_summary

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")


def _ok_groq_response() -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "model": "openai/gpt-oss-120b",
            "choices": [{"message": {"content": '{"ok": true}'}}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
        },
    )


def test_groq_retries_5xx_once_with_backoff_then_succeeds() -> None:
    calls = 0
    sleeps: list[float] = []

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(
                503, json={"error": {"type": "server_error", "code": "overloaded"}}
            )
        return _ok_groq_response()

    client = httpx.Client(transport=httpx.MockTransport(handler))
    llm = GroqLLM(
        api_key="test-key",
        client=client,
        max_provider_retries=1,
        provider_retry_backoff_seconds=2.0,
        sleep_fn=sleeps.append,
    )
    resp = llm.complete([Message(role="user", content="hello")])
    assert resp.text == '{"ok": true}'
    assert calls == 2
    assert sleeps == [2.0]


def test_groq_retries_network_error_once_then_raises_if_persistent() -> None:
    calls = 0
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        raise httpx.ReadTimeout("timed out", request=request)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    llm = GroqLLM(
        api_key="test-key",
        client=client,
        max_provider_retries=1,
        provider_retry_backoff_seconds=1.5,
        sleep_fn=sleeps.append,
    )
    with pytest.raises(LLMProviderError):
        llm.complete([Message(role="user", content="hello")])
    assert calls == 2
    assert sleeps == [1.5]


def test_groq_does_not_retry_4xx_client_errors() -> None:
    calls = 0
    sleeps: list[float] = []

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(400, json={"error": {"type": "invalid_request_error"}})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    llm = GroqLLM(
        api_key="test-key",
        client=client,
        max_provider_retries=1,
        provider_retry_backoff_seconds=2.0,
        sleep_fn=sleeps.append,
    )
    with pytest.raises(LLMProviderError):
        llm.complete([Message(role="user", content="hello")])
    assert calls == 1
    assert sleeps == []


class _AlwaysFailProviderLLM(LLMClient):
    def complete(self, messages: list[Message], json_schema: dict | None = None) -> LLMResponse:
        raise LLMProviderError("simulated upstream 503", status_code=503)


def test_eval_reports_provider_errors_separately_and_still_fails_thresholds() -> None:
    report = run_suite(
        "leases-hard",
        pack=SAMPLE_PACK,
        llm=_AlwaysFailProviderLLM(),
        case_ids={"hard-05-long-buried-deposit-entry"},
        write_results=False,
    )
    assert report.provider_error_count == 1
    assert report.provider_error_cases == ["hard-05-long-buried-deposit-entry"]
    assert report.cases[0].provider_error is True
    assert report.passed_thresholds is False
    assert any("provider error" in f for f in report.threshold_failures)

    md = render_markdown_summary(report)
    assert "**Provider errors:** 1 (hard-05-long-buried-deposit-entry)" in md
