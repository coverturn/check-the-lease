"""Groq OpenAI-compatible HTTP implementation of LLMClient."""

from __future__ import annotations

import json
import os
import re
import time
from collections.abc import Callable
from typing import Any

import httpx

from engine.llm.base import (
    LLMClient,
    LLMProviderError,
    LLMRateLimitError,
    LLMResponse,
    Message,
)

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"

# Listed GroqCloud pricing in USD per 1,000,000 tokens (input, output).
# Source: https://groq.com/pricing (checked 2026-11-30).
GROQ_MODEL_PRICING_PER_MILLION: dict[str, tuple[float, float]] = {
    "openai/gpt-oss-120b": (0.15, 0.60),
}

DEFAULT_MAX_RATE_LIMIT_RETRIES = 4
DEFAULT_MAX_RATE_LIMIT_WAIT_SECONDS = 30.0
DEFAULT_MAX_PROVIDER_RETRIES = 1
DEFAULT_PROVIDER_RETRY_BACKOFF_SECONDS = 2.0

_RETRY_MINUTES_SECONDS = re.compile(
    r"try again in\s+(?:(\d+(?:\.\d+)?)m)?(\d+(?:\.\d+)?)(ms|s)", re.IGNORECASE
)


def estimate_cost_usd(
    model: str,
    prompt_tokens: int,
    completion_tokens: int,
) -> float | None:
    """Estimate call cost in USD from listed per-million-token pricing, or None if unknown."""
    rates = GROQ_MODEL_PRICING_PER_MILLION.get(model)
    if rates is None:
        return None
    input_rate, output_rate = rates
    cost = (prompt_tokens * input_rate + completion_tokens * output_rate) / 1_000_000.0
    return round(cost, 8)


def parse_retry_after_seconds(response: httpx.Response, attempt: int) -> float:
    """Read the provider's suggested wait time from Retry-After or Groq's error message."""
    header = response.headers.get("retry-after")
    if header:
        try:
            parsed = float(header.strip())
            if parsed > 0:
                return parsed
        except ValueError:
            pass

    try:
        body = response.json()
        message = str(body.get("error", {}).get("message", ""))
    except ValueError:
        message = response.text[:300]

    match = _RETRY_MINUTES_SECONDS.search(message)
    if match:
        minutes = float(match.group(1) or 0.0)
        value = float(match.group(2))
        unit = match.group(3).lower()
        seconds = (value / 1000.0) if unit == "ms" else value
        total = minutes * 60.0 + seconds
        if total > 0:
            return total

    return float(min(8.0, 1.0 * (2**attempt)))



def _safe_error_detail(response: httpx.Response) -> str:
    """Return only the provider's error type and code, never its message or body.

    A provider error body can echo part of the request or the partial model output,
    which may contain document text. Only short machine identifiers are kept for logs.
    """
    try:
        error = response.json().get("error") or {}
    except (ValueError, AttributeError):
        return "unparsed error body"
    if not isinstance(error, dict):
        return "unparsed error body"
    parts = []
    for key in ("type", "code"):
        value = error.get(key)
        if isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_.-]{1,64}", value):
            parts.append(f"{key}={value}")
    return " ".join(parts) or "no error code"

class GroqLLM(LLMClient):
    """Calls Groq's OpenAI-compatible chat completions endpoint via httpx."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        timeout: float = 60.0,
        client: httpx.Client | None = None,
        max_rate_limit_retries: int = DEFAULT_MAX_RATE_LIMIT_RETRIES,
        max_rate_limit_wait_seconds: float = DEFAULT_MAX_RATE_LIMIT_WAIT_SECONDS,
        max_provider_retries: int = DEFAULT_MAX_PROVIDER_RETRIES,
        provider_retry_backoff_seconds: float = DEFAULT_PROVIDER_RETRY_BACKOFF_SECONDS,
        sleep_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        resolved_key = api_key if api_key is not None else os.environ.get("GROQ_API_KEY", "")
        if not resolved_key.strip():
            raise LLMProviderError("GROQ_API_KEY is not configured")
        self._api_key = resolved_key.strip()
        self.model = (model or os.environ.get("GROQ_MODEL") or DEFAULT_GROQ_MODEL).strip()
        self._timeout = timeout
        self._owns_client = client is None
        self._client = client if client is not None else httpx.Client(timeout=timeout)
        self._max_rate_limit_retries = max_rate_limit_retries
        self._max_rate_limit_wait_seconds = max_rate_limit_wait_seconds
        self._max_provider_retries = max(0, max_provider_retries)
        self._provider_retry_backoff_seconds = max(0.0, provider_retry_backoff_seconds)
        self._sleep = sleep_fn

    def close(self) -> None:
        """Close the internally managed httpx.Client connection pool."""
        if self._owns_client:
            self._client.close()

    def _post_once(
        self, headers: dict[str, str], payload: dict[str, Any]
    ) -> httpx.Response:
        return self._client.post(GROQ_URL, headers=headers, json=payload, timeout=self._timeout)

    def complete(
        self,
        messages: list[Message],
        json_schema: dict[str, Any] | None = None,
    ) -> LLMResponse:
        """Send messages to Groq at temperature 0, retrying HTTP 429 up to a wait ceiling."""
        formatted_messages = [m.model_dump() for m in messages]
        payload: dict[str, Any] = {
            "model": self.model,
            "temperature": 0,
            "messages": formatted_messages,
        }
        if json_schema is not None:
            payload["response_format"] = {"type": "json_object"}
            schema_note = (
                "Return ONLY valid JSON matching this JSON schema:\n"
                f"{json.dumps(json_schema, separators=(',', ':'))}"
            )
            if formatted_messages and formatted_messages[0]["role"] == "system":
                formatted_messages[0] = {
                    "role": "system",
                    "content": f"{formatted_messages[0]['content']}\n\n{schema_note}",
                }
            else:
                formatted_messages.insert(0, {"role": "system", "content": schema_note})

        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }

        started = time.perf_counter()
        total_waited = 0.0
        rate_limit_attempts = 0
        provider_attempts = 0
        response: httpx.Response | None = None

        while True:
            try:
                response = self._post_once(headers, payload)
            except httpx.HTTPError as exc:
                if provider_attempts < self._max_provider_retries:
                    provider_attempts += 1
                    wait = self._provider_retry_backoff_seconds * provider_attempts
                    if wait > 0:
                        self._sleep(wait)
                    continue
                raise LLMProviderError(
                    "Model provider request failed", detail=type(exc).__name__
                ) from exc

            if response.status_code == 429:
                wait_seconds = max(0.25, parse_retry_after_seconds(response, rate_limit_attempts))
                if (
                    rate_limit_attempts >= self._max_rate_limit_retries
                    or total_waited + wait_seconds > self._max_rate_limit_wait_seconds
                ):
                    raise LLMRateLimitError(
                        "Model provider is busy right now. Please try again in about a minute."
                    )
                self._sleep(wait_seconds)
                total_waited += wait_seconds
                rate_limit_attempts += 1
                continue

            if response.status_code >= 500 and provider_attempts < self._max_provider_retries:
                provider_attempts += 1
                wait = self._provider_retry_backoff_seconds * provider_attempts
                if wait > 0:
                    self._sleep(wait)
                continue

            if response.status_code == 400 and provider_attempts < self._max_provider_retries:
                detail = _safe_error_detail(response)
                if "json_validate_failed" in detail:
                    provider_attempts += 1
                    wait = self._provider_retry_backoff_seconds * provider_attempts
                    if wait > 0:
                        self._sleep(wait)
                    continue

            if response.status_code >= 400:
                break

            try:
                data = response.json()
            except ValueError as exc:
                if provider_attempts < self._max_provider_retries:
                    provider_attempts += 1
                    wait = self._provider_retry_backoff_seconds * provider_attempts
                    if wait > 0:
                        self._sleep(wait)
                    continue
                raise LLMProviderError("Model provider returned invalid JSON") from exc

            choices = data.get("choices") or []
            content = choices[0].get("message", {}).get("content") if choices else None
            if not isinstance(content, str) or not content.strip():
                if provider_attempts < self._max_provider_retries:
                    provider_attempts += 1
                    wait = self._provider_retry_backoff_seconds * provider_attempts
                    if wait > 0:
                        self._sleep(wait)
                    continue
                raise LLMProviderError("Model provider returned empty content")

            duration_ms = (time.perf_counter() - started) * 1000.0
            usage = data.get("usage") or {}
            prompt_tokens = int(usage.get("prompt_tokens") or 0)
            completion_tokens = int(usage.get("completion_tokens") or 0)
            total_tokens = int(usage.get("total_tokens") or (prompt_tokens + completion_tokens))
            resolved_model = str(data.get("model") or self.model)

            return LLMResponse(
                text=content,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                total_tokens=total_tokens,
                duration_ms=duration_ms,
                model=resolved_model,
                cost_usd=estimate_cost_usd(resolved_model, prompt_tokens, completion_tokens),
            )

        assert response is not None
        raise LLMProviderError(
            f"Model provider returned HTTP {response.status_code}",
            status_code=response.status_code,
            detail=_safe_error_detail(response),
        )
