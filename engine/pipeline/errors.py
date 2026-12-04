"""Typed user-safe pipeline errors."""

from __future__ import annotations


class PipelineError(Exception):
    """Base error with a machine-readable code and safe user-facing message."""

    def __init__(
        self,
        user_message: str,
        *,
        code: str = "PIPELINE_ERROR",
        http_status: int = 500,
    ) -> None:
        super().__init__(user_message)
        self.user_message = user_message
        self.code = code
        self.http_status = http_status


class IngestError(PipelineError):
    """Raised when an uploaded document cannot be accepted or read."""

    def __init__(self, user_message: str, *, code: str = "INGEST_ERROR") -> None:
        super().__init__(user_message, code=code, http_status=400)


class StepValidationError(PipelineError):
    """Raised when a model step produces invalid output even after retrying once."""

    def __init__(self, step: str, detail: str = "") -> None:
        self.step = step
        self.detail = detail
        super().__init__(
            "The analysis could not be completed. Please try again in a moment.",
            code="STEP_VALIDATION_ERROR",
            http_status=500,
        )
