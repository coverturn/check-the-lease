"""Record and replay real LLM responses for deterministic offline PR evaluation (audit finding 8).

Fixtures store only synthetic eval case IDs and the raw structured JSON responses
produced by a real model run (no user documents, no API keys).
"""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

from engine.llm.base import LLMClient, LLMResponse, Message


class RecordingLLM(LLMClient):
    """Wrap a live LLMClient and capture every response in call order."""

    def __init__(self, inner: LLMClient) -> None:
        self._inner = inner
        self._lock = threading.Lock()
        self.recorded: list[dict[str, Any]] = []

    def complete(
        self,
        messages: list[Message],
        json_schema: dict[str, Any] | None = None,
    ) -> LLMResponse:
        response = self._inner.complete(messages, json_schema=json_schema)
        with self._lock:
            self.recorded.append(response.model_dump(mode="json"))
        return response


class ReplayLLM(LLMClient):
    """Replay recorded real-model LLMResponse objects in exact call order offline."""

    def __init__(self, recorded_responses: list[dict[str, Any]], *, case_id: str) -> None:
        self._responses = [LLMResponse.model_validate(item) for item in recorded_responses]
        self._case_id = case_id
        self._index = 0
        self._lock = threading.Lock()

    def complete(
        self,
        messages: list[Message],
        json_schema: dict[str, Any] | None = None,
    ) -> LLMResponse:
        required_keys = (
            set(json_schema.get("required", ()))
            if isinstance(json_schema, dict)
            else set()
        )
        with self._lock:
            while self._index < len(self._responses):
                response = self._responses[self._index]
                self._index += 1
                if not required_keys:
                    return response
                try:
                    parsed = json.loads(response.text)
                except ValueError:
                    return response
                if isinstance(parsed, dict) and required_keys.issubset(parsed.keys()):
                    return response
            raise RuntimeError(
                f"ReplayLLM for '{self._case_id}' ran out of recorded responses "
                f"matching schema after {self._index} calls"
            )


def load_replay_fixture(path: Path) -> dict[str, list[dict[str, Any]]]:
    """Load a recorded-response JSON fixture keyed by case_id."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    cases = raw.get("cases") if isinstance(raw, dict) else None
    if not isinstance(cases, dict):
        raise ValueError(f"Invalid replay fixture format in {path}")
    return {str(k): list(v) for k, v in cases.items()}


def save_replay_fixture(
    path: Path,
    cases: dict[str, list[dict[str, Any]]],
    *,
    model: str | None = None,
) -> None:
    """Merge and save recorded real-model responses to disk."""
    existing: dict[str, list[dict[str, Any]]] = {}
    if path.is_file():
        try:
            existing = load_replay_fixture(path)
        except Exception:
            existing = {}
    existing.update(cases)
    payload = {
        "description": "Recorded real-model responses on synthetic eval cases for PR gating.",
        "model": model or "unknown",
        "cases": dict(sorted(existing.items())),
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
