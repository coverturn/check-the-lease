"""Groq OpenAI-compatible HTTP implementation of LLMClient."""

from __future__ import annotations

import json
import os
import time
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


class GroqLLM(LLMClient):
    """Calls Groq's OpenAI-compatible chat completions endpoint via httpx."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        timeout: float = 60.0,
        client: httpx.Client | None = None,
    ) -> None:
        resolved_key = api_key if api_key is not None else os.environ.get("GROQ_API_KEY", "")
        if not resolved_key.strip():
            raise LLMProviderError("GROQ_API_KEY is not configured")
        self._api_key = resolved_key.strip()
        self.model = (model or os.environ.get("GROQ_MODEL") or DEFAULT_GROQ_MODEL).strip()
        self._timeout = timeout
        self._client = client

    def complete(
        self,
        messages: list[Message],
        json_schema: dict[str, Any] | None = None,
    ) -> LLMResponse:
        """Send messages to Groq at temperature 0 and return an LLMResponse."""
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
        try:
            if self._client is not None:
                response = self._client.post(
                    GROQ_URL, headers=headers, json=payload, timeout=self._timeout
                )
            else:
                with httpx.Client(timeout=self._timeout) as client:
                    response = client.post(GROQ_URL, headers=headers, json=payload)
        except httpx.HTTPError as exc:
            raise LLMProviderError("Model provider request failed", detail=str(exc)) from exc

        duration_ms = (time.perf_counter() - started) * 1000.0

        if response.status_code == 429:
            raise LLMRateLimitError("Model provider rate limit exceeded")

        if response.status_code >= 400:
            raise LLMProviderError(
                f"Model provider returned HTTP {response.status_code}",
                status_code=response.status_code,
                detail=response.text[:300],
            )

        try:
            data = response.json()
        except ValueError as exc:
            raise LLMProviderError("Model provider returned invalid JSON") from exc

        choices = data.get("choices") or []
        content = choices[0].get("message", {}).get("content") if choices else None
        if not isinstance(content, str) or not content.strip():
            raise LLMProviderError("Model provider returned empty content")

        usage = data.get("usage") or {}
        prompt_tokens = int(usage.get("prompt_tokens") or 0)
        completion_tokens = int(usage.get("completion_tokens") or 0)
        total_tokens = int(usage.get("total_tokens") or (prompt_tokens + completion_tokens))

        return LLMResponse(
            text=content,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=total_tokens,
            duration_ms=duration_ms,
            model=str(data.get("model") or self.model),
        )
