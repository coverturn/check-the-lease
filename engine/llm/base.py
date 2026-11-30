"""Core model wrapper interface, message models, and typed provider errors."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Literal

from pydantic import BaseModel


class LLMRateLimitError(Exception):
    """Raised when the model provider responds with HTTP 429 rate limiting."""


class LLMProviderError(Exception):
    """Raised for any non-rate-limit failure from the model provider.

    Internal details are kept on ``detail`` for server logs only and must never
    be returned in an HTTP API response.
    """

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        detail: str | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.detail = detail


class Message(BaseModel):
    """A single chat message sent to a language model."""

    role: Literal["system", "user", "assistant"]
    content: str


class LLMResponse(BaseModel):
    """Structured result returned by a model call."""

    text: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    duration_ms: float = 0.0
    model: str = ""
    cost_usd: float | None = None


class LLMClient(ABC):
    """Minimal provider-agnostic interface for chat completions."""

    @abstractmethod
    def complete(
        self,
        messages: list[Message],
        json_schema: dict[str, Any] | None = None,
    ) -> LLMResponse:
        """Run a completion and return raw text, token counts, and elapsed time."""
