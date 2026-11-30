"""Deterministic in-memory LLM double for offline unit tests."""

from __future__ import annotations

import json
import threading
from collections.abc import Callable, Sequence
from typing import Any

from engine.llm.base import LLMClient, LLMResponse, Message

ResponseItem = str | dict[str, Any] | LLMResponse | Exception
ResponseHandler = Callable[[list[Message], dict[str, Any] | None], ResponseItem]


class FakeLLM(LLMClient):
    """Returns canned responses in sequence or via a callback, with no network I/O."""

    def __init__(
        self,
        responses: Sequence[ResponseItem] | None = None,
        *,
        handler: ResponseHandler | None = None,
        model: str = "fake-llm",
    ) -> None:
        if responses is None and handler is None:
            raise ValueError("FakeLLM requires either responses or handler")
        self._responses = list(responses) if responses is not None else None
        self._handler = handler
        self._index = 0
        self.model = model
        self.calls: list[tuple[list[Message], dict[str, Any] | None]] = []
        self._lock = threading.Lock()

    def complete(
        self,
        messages: list[Message],
        json_schema: dict[str, Any] | None = None,
    ) -> LLMResponse:
        """Record the call and return the next canned response."""
        with self._lock:
            self.calls.append((list(messages), json_schema))
            if self._handler is None:
                assert self._responses is not None
                if self._index >= len(self._responses):
                    raise RuntimeError(
                        f"FakeLLM ran out of canned responses after {self._index} calls"
                    )
                item: ResponseItem = self._responses[self._index]
                self._index += 1
            else:
                item = None  # resolved outside lock so concurrent handlers truly overlap

        if self._handler is not None:
            item = self._handler(messages, json_schema)

        if isinstance(item, Exception):
            raise item
        if isinstance(item, LLMResponse):
            return item

        text = json.dumps(item) if isinstance(item, dict) else item
        prompt_tokens = sum(len(m.content.split()) for m in messages)
        completion_tokens = len(text.split())
        return LLMResponse(
            text=text,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
            duration_ms=1.0,
            model=self.model,
        )
