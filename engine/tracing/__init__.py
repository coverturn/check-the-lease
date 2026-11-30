"""Tracing and structured JSON logging utilities for the engine."""

from engine.tracing.logging import JsonLogFormatter, configure_logging
from engine.tracing.otel import (
    configure_tracing,
    current_trace_id_hex,
    flush_tracing,
    get_tracer,
    reset_tracing,
    run_in_otel_context,
)
from engine.tracing.trace import TraceEntry, utc_now

__all__ = [
    "JsonLogFormatter",
    "TraceEntry",
    "configure_logging",
    "configure_tracing",
    "current_trace_id_hex",
    "flush_tracing",
    "get_tracer",
    "reset_tracing",
    "run_in_otel_context",
    "utc_now",
]
