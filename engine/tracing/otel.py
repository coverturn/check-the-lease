"""OpenTelemetry tracing setup for Cloud Trace (Cloud Run) and console (local).

Privacy guarantee: spans carry only operational metadata (step names, model IDs,
token counts, cost, duration, and outcome codes). Document text, question text,
and secrets are never attached to spans.
"""

from __future__ import annotations

import logging
import os
from collections.abc import Callable
from typing import Any

from opentelemetry import context as otel_context
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import (
    BatchSpanProcessor,
    ConsoleSpanExporter,
    SimpleSpanProcessor,
    SpanExporter,
)
from opentelemetry.sdk.trace.sampling import ALWAYS_ON
from opentelemetry.trace import Tracer

logger = logging.getLogger(__name__)

SERVICE_NAME = "ctl-engine"

_ACTIVE_PROVIDER: TracerProvider | None = None
_GLOBAL_SET = False


def is_cloud_run_env() -> bool:
    """Return True when running inside Google Cloud Run."""
    return bool(os.environ.get("K_SERVICE"))


def _build_default_exporter(project_id: str | None = None) -> SpanExporter | None:
    """Select Cloud Trace on Cloud Run, or ConsoleSpanExporter locally."""
    mode = os.environ.get("OTEL_TRACES_EXPORTER", "").strip().lower()
    if mode in {"none", "off", "disabled"}:
        return None

    if mode == "cloud_trace" or (not mode and is_cloud_run_env()):
        from opentelemetry.exporter.cloud_trace import CloudTraceSpanExporter

        resolved_project = project_id or os.environ.get("GCP_PROJECT_ID") or None
        return CloudTraceSpanExporter(project_id=resolved_project)

    return ConsoleSpanExporter()


def configure_tracing(
    exporter: SpanExporter | None = None,
    *,
    project_id: str | None = None,
    service_name: str = SERVICE_NAME,
    simple_processor: bool | None = None,
) -> TracerProvider:
    """Configure OpenTelemetry tracing and return the active TracerProvider.

    When ``exporter`` is omitted, uses ``CloudTraceSpanExporter`` on Cloud Run
    (``K_SERVICE`` set) and ``ConsoleSpanExporter`` locally (unless
    ``OTEL_TRACES_EXPORTER=none``).
    """
    global _ACTIVE_PROVIDER, _GLOBAL_SET

    provider = TracerProvider(
        resource=Resource.create({"service.name": service_name}),
        sampler=ALWAYS_ON,
    )
    chosen_exporter = exporter if exporter is not None else _build_default_exporter(project_id)

    if chosen_exporter is not None:
        use_simple = (
            simple_processor
            if simple_processor is not None
            else isinstance(chosen_exporter, ConsoleSpanExporter)
            or exporter is not None
        )
        processor = (
            SimpleSpanProcessor(chosen_exporter)
            if use_simple
            else BatchSpanProcessor(chosen_exporter)
        )
        provider.add_span_processor(processor)

    _ACTIVE_PROVIDER = provider
    if not _GLOBAL_SET:
        trace.set_tracer_provider(provider)
        _GLOBAL_SET = True

    return provider


def reset_tracing() -> None:
    """Clear the active module-level TracerProvider (intended for tests)."""
    global _ACTIVE_PROVIDER
    _ACTIVE_PROVIDER = None


def get_tracer(name: str = SERVICE_NAME) -> Tracer:
    """Return a Tracer from the active provider, or the OpenTelemetry default tracer."""
    if _ACTIVE_PROVIDER is not None:
        return _ACTIVE_PROVIDER.get_tracer(name)
    return trace.get_tracer(name)


def flush_tracing(timeout_millis: int = 5000) -> bool:
    """Force-flush buffered spans (important on Cloud Run before request exit)."""
    if _ACTIVE_PROVIDER is None:
        return True
    try:
        return bool(_ACTIVE_PROVIDER.force_flush(timeout_millis))
    except Exception:
        logger.warning("Failed to flush OpenTelemetry spans")
        return False


def current_trace_id_hex() -> str | None:
    """Return the active 32-char hex trace ID, or None if no valid span is active."""
    span = trace.get_current_span()
    if span is None:
        return None
    ctx = span.get_span_context()
    if not ctx or not ctx.is_valid:
        return None
    return f"{ctx.trace_id:032x}"


def run_in_otel_context[T](
    parent_ctx: otel_context.Context,
    fn: Callable[..., T],
    *args: Any,
    **kwargs: Any,
) -> T:
    """Execute ``fn`` inside a propagated OpenTelemetry context (for worker threads)."""
    token = otel_context.attach(parent_ctx)
    try:
        return fn(*args, **kwargs)
    finally:
        otel_context.detach(token)
