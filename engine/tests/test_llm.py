"""Offline unit tests for the LLM wrapper interface, GroqLLM, and FakeLLM."""

from __future__ import annotations

import json

import httpx
import pytest

from engine.llm import (
    DEFAULT_GROQ_MODEL,
    FakeLLM,
    GroqLLM,
    LLMProviderError,
    LLMRateLimitError,
    Message,
    estimate_cost_usd,
)


def test_fake_llm_returns_canned_responses_and_records_calls() -> None:
    fake = FakeLLM([{"ok": True}, "plain text"])
    first = fake.complete([Message(role="user", content="hello")], json_schema={"type": "object"})
    second = fake.complete([Message(role="user", content="world")])

    assert json.loads(first.text) == {"ok": True}
    assert second.text == "plain text"
    assert len(fake.calls) == 2
    assert first.total_tokens == first.prompt_tokens + first.completion_tokens


def test_fake_llm_raises_canned_exception() -> None:
    fake = FakeLLM([LLMRateLimitError("slow down")])
    with pytest.raises(LLMRateLimitError):
        fake.complete([Message(role="user", content="hi")])


def test_groq_llm_requires_api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    with pytest.raises(LLMProviderError, match="GROQ_API_KEY"):
        GroqLLM()


def test_groq_llm_sends_temperature_zero_and_parses_usage() -> None:
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["headers"] = dict(request.headers)
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(
            200,
            json={
                "model": DEFAULT_GROQ_MODEL,
                "choices": [{"message": {"content": '{"answer": 42}'}}],
                "usage": {"prompt_tokens": 12, "completion_tokens": 8, "total_tokens": 20},
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    llm = GroqLLM(api_key="test-key", client=client)
    res = llm.complete(
        [Message(role="system", content="Be concise."), Message(role="user", content="Hi")],
        json_schema={"type": "object"},
    )

    body = captured["body"]
    assert isinstance(body, dict)
    assert body["model"] == DEFAULT_GROQ_MODEL
    assert body["temperature"] == 0
    assert body["response_format"] == {"type": "json_object"}
    assert res.text == '{"answer": 42}'
    assert res.prompt_tokens == 12
    assert res.completion_tokens == 8
    assert res.total_tokens == 20
    assert res.duration_ms >= 0.0


def test_groq_llm_maps_429_to_rate_limit_error() -> None:
    waits: list[float] = []

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            429,
            headers={"Retry-After": "2"},
            json={"error": {"message": "Rate limit reached"}},
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    llm = GroqLLM(
        api_key="test-key",
        client=client,
        max_rate_limit_retries=2,
        max_rate_limit_wait_seconds=10.0,
        sleep_fn=waits.append,
    )
    with pytest.raises(LLMRateLimitError, match="busy"):
        llm.complete([Message(role="user", content="Hi")])
    assert waits == [2.0, 2.0]


def test_groq_llm_retries_429_using_provider_wait_and_succeeds() -> None:
    waits: list[float] = []
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return httpx.Response(
                429,
                json={"error": {"message": "Rate limit reached. Please try again in 1.25s."}},
            )
        return httpx.Response(
            200,
            json={
                "model": DEFAULT_GROQ_MODEL,
                "choices": [{"message": {"content": '{"ok": true}'}}],
                "usage": {"prompt_tokens": 1000, "completion_tokens": 500, "total_tokens": 1500},
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    llm = GroqLLM(api_key="test-key", client=client, sleep_fn=waits.append)
    res = llm.complete([Message(role="user", content="Hi")])
    assert attempts == 2
    assert waits == [1.25]
    assert res.cost_usd == estimate_cost_usd(DEFAULT_GROQ_MODEL, 1000, 500)
    assert res.cost_usd == pytest.approx(0.00045)


def test_groq_llm_respects_wait_ceiling_on_large_retry_after() -> None:
    waits: list[float] = []

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, headers={"Retry-After": "120"})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    llm = GroqLLM(
        api_key="test-key",
        client=client,
        max_rate_limit_wait_seconds=30.0,
        sleep_fn=waits.append,
    )
    with pytest.raises(LLMRateLimitError):
        llm.complete([Message(role="user", content="Hi")])
    assert waits == []


def test_groq_llm_maps_500_to_provider_error_without_exposing_body_in_str() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, text='{"error":{"message":"Invalid key sk-secret-value"}}')

    client = httpx.Client(transport=httpx.MockTransport(handler))
    llm = GroqLLM(api_key="test-key", client=client)
    with pytest.raises(LLMProviderError) as exc_info:
        llm.complete([Message(role="user", content="Hi")])

    assert exc_info.value.status_code == 401
    assert "sk-secret-value" not in str(exc_info.value)
