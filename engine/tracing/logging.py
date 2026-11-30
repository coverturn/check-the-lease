"""Structured single-line JSON logging to stdout for Cloud Logging and local runs.

Privacy guarantee: only explicitly allowed operational fields are emitted.
Document text, question text, and API/engine keys must never be passed to logs.
"""

from __future__ import annotations

import json
import logging
import os
import sys
from datetime import UTC, datetime
from typing import Any

from engine.tracing.otel import current_trace_id_hex

_ALLOWED_EXTRA_FIELDS = frozenset(
    {
        "event",
        "route",
        "status_code",
        "duration_ms",
        "model",
        "model_calls",
        "prompt_tokens",
        "completion_tokens",
        "total_tokens",
        "cost_usd",
        "outcome",
        "error_code",
        "jurisdiction",
        "issue_count",
        "step",
        "answered",
        "citation_count",
    }
)


class JsonLogFormatter(logging.Formatter):
    """Format log records as single-line Cloud Logging-compatible JSON objects."""

    def __init__(self, *, project_id: str | None = None) -> None:
        super().__init__()
        self._project_id = project_id

    def format(self, record: logging.LogRecord) -> str:
        """Render a LogRecord as a compact JSON line."""
        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=UTC).isoformat(),
            "severity": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }

        trace_id = current_trace_id_hex()
        if trace_id is not None:
            payload["trace_id"] = trace_id
            project = self._project_id or os.environ.get("GCP_PROJECT_ID")
            if project:
                payload["logging.googleapis.com/trace"] = (
                    f"projects/{project}/traces/{trace_id}"
                )

        for key in _ALLOWED_EXTRA_FIELDS:
            value = getattr(record, key, None)
            if value is not None:
                payload[key] = value

        if record.exc_info and record.exc_info[0] is not None:
            payload["exception_type"] = record.exc_info[0].__name__

        return json.dumps(payload, separators=(",", ":"), default=str)


def configure_logging(level: str | int | None = None) -> logging.Logger:
    """Configure the ``engine`` logger hierarchy to emit JSON lines to stdout."""
    resolved_level: str | int
    if level is not None:
        resolved_level = level
    else:
        resolved_level = os.environ.get("LOG_LEVEL", "INFO").upper()

    engine_logger = logging.getLogger("engine")
    engine_logger.setLevel(resolved_level)

    has_json_handler = any(
        isinstance(getattr(h, "formatter", None), JsonLogFormatter)
        for h in engine_logger.handlers
    )
    if not has_json_handler:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(JsonLogFormatter())
        engine_logger.addHandler(handler)
        engine_logger.propagate = False

    return engine_logger
