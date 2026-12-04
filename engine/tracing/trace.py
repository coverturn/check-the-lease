"""Step-level trace entry model and helper for recording pipeline spans.

Trace entries store timings, token counts, optional cost, and status only.
They never store document text.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, Field


class TraceEntry(BaseModel):
    """Metadata recorded for a single pipeline step or model call."""

    step: str
    started_at: datetime
    duration_ms: float = Field(ge=0.0)
    model_calls: int = Field(default=0, ge=0)
    prompt_tokens: int = Field(default=0, ge=0)
    completion_tokens: int = Field(default=0, ge=0)
    total_tokens: int = Field(default=0, ge=0)
    cost_usd: float | None = None
    status: Literal["ok", "error", "skipped"] = "ok"
    model: str | None = None
    error_code: str | None = None


def utc_now() -> datetime:
    """Return the current timezone-aware UTC timestamp."""
    return datetime.now(UTC)
