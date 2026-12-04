"""Pipeline runner: executes all eight steps in order and collects trace entries."""

from __future__ import annotations

import time
from collections.abc import Callable
from datetime import datetime
from typing import Literal

from opentelemetry.trace import Span, Status, StatusCode

from engine.llm.base import LLMClient, LLMResponse, UsageCollectorLLM
from engine.packs.schema import Pack
from engine.pipeline.analyse import analyse_clauses
from engine.pipeline.errors import PipelineError
from engine.pipeline.escalate import escalate_findings
from engine.pipeline.extract import extract_clauses
from engine.pipeline.ingest import ingest
from engine.pipeline.models import Decision, Intake, PipelineRunResult
from engine.pipeline.output import build_output
from engine.pipeline.plan import plan_scan
from engine.pipeline.score import score_findings
from engine.pipeline.self_check import self_check_findings
from engine.retrieval import RuleRetriever, create_retriever
from engine.tracing.otel import get_tracer
from engine.tracing.trace import TraceEntry, utc_now


def _apply_step_span_attributes(span: Span, entry: TraceEntry) -> None:
    """Attach operational metadata from a TraceEntry to an OpenTelemetry span."""
    span.set_attribute("step", entry.step)
    span.set_attribute("model", entry.model or "none")
    span.set_attribute("model_calls", entry.model_calls)
    span.set_attribute("prompt_tokens", entry.prompt_tokens)
    span.set_attribute("completion_tokens", entry.completion_tokens)
    span.set_attribute("total_tokens", entry.total_tokens)
    span.set_attribute("cost_usd", entry.cost_usd or 0.0)
    span.set_attribute("duration_ms", entry.duration_ms)
    span.set_attribute("outcome", entry.status)
    if entry.error_code:
        span.set_attribute("error_code", entry.error_code)
    if entry.status == "error":
        span.set_status(Status(StatusCode.ERROR, entry.error_code or "error"))


def _attach_root_usage(root_span: Span, traces: list[TraceEntry]) -> None:
    """Attach aggregated model calls, tokens, and cost to the root scan span."""
    total_model_calls = sum(t.model_calls for t in traces)
    total_prompt = sum(t.prompt_tokens for t in traces)
    total_completion = sum(t.completion_tokens for t in traces)
    total_tokens = sum(t.total_tokens for t in traces)
    costs = [t.cost_usd for t in traces if t.cost_usd is not None]
    total_cost = round(sum(costs), 8) if costs else 0.0
    primary_model = next((t.model for t in traces if t.model), "none")
    root_span.set_attribute("model", primary_model)
    root_span.set_attribute("model_calls", total_model_calls)
    root_span.set_attribute("prompt_tokens", total_prompt)
    root_span.set_attribute("completion_tokens", total_completion)
    root_span.set_attribute("total_tokens", total_tokens)
    root_span.set_attribute("cost_usd", total_cost)


def _build_trace(
    step: str,
    started_at: datetime,
    elapsed_ms: float,
    responses: list[LLMResponse],
    *,
    status: Literal["ok", "error", "skipped"] = "ok",
    error_code: str | None = None,
) -> TraceEntry:
    """Create a TraceEntry aggregating token usage without storing any document text."""
    prompt_tokens = sum(r.prompt_tokens for r in responses)
    completion_tokens = sum(r.completion_tokens for r in responses)
    total_tokens = sum(r.total_tokens for r in responses)
    costs = [r.cost_usd for r in responses if r.cost_usd is not None]
    cost_usd = round(sum(costs), 8) if costs else None
    model = next((r.model for r in responses if r.model), None)
    return TraceEntry(
        step=step,
        started_at=started_at,
        duration_ms=round(elapsed_ms, 2),
        model_calls=len(responses),
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
        cost_usd=cost_usd,
        status=status,
        model=model,
        error_code=error_code,
    )


def _run_code_step[T](
    step_name: str,
    fn: Callable[[], T],
    traces: list[TraceEntry],
) -> T:
    """Run a code-only step inside an OpenTelemetry span and record its TraceEntry."""
    started_at = utc_now()
    t0 = time.perf_counter()
    tracer = get_tracer()
    with tracer.start_as_current_span(f"pipeline.step.{step_name}") as span:
        try:
            output = fn()
        except PipelineError as exc:
            elapsed = (time.perf_counter() - t0) * 1000.0
            entry = _build_trace(
                step_name, started_at, elapsed, [], status="error", error_code=exc.code
            )
            traces.append(entry)
            _apply_step_span_attributes(span, entry)
            raise
        except Exception:
            elapsed = (time.perf_counter() - t0) * 1000.0
            entry = _build_trace(
                step_name, started_at, elapsed, [], status="error", error_code="UNEXPECTED_ERROR"
            )
            traces.append(entry)
            _apply_step_span_attributes(span, entry)
            raise

        elapsed = (time.perf_counter() - t0) * 1000.0
        entry = _build_trace(step_name, started_at, elapsed, [])
        traces.append(entry)
        _apply_step_span_attributes(span, entry)
        return output


def _run_llm_step[T](
    step_name: str,
    fn: Callable[[], tuple[T, list[LLMResponse]]],
    traces: list[TraceEntry],
    collector: UsageCollectorLLM,
) -> T:
    """Run a model-backed step inside an OpenTelemetry span and record its TraceEntry.

    Even when a step raises partway through, any model calls completed before the
    failure are captured from ``collector`` so tokens and cost are never lost.
    """
    started_at = utc_now()
    t0 = time.perf_counter()
    start_idx = collector.count
    tracer = get_tracer()
    with tracer.start_as_current_span(f"pipeline.step.{step_name}") as span:
        try:
            output, responses = fn()
        except PipelineError as exc:
            elapsed = (time.perf_counter() - t0) * 1000.0
            partial = collector.slice_from(start_idx)
            entry = _build_trace(
                step_name, started_at, elapsed, partial, status="error", error_code=exc.code
            )
            traces.append(entry)
            _apply_step_span_attributes(span, entry)
            raise
        except Exception as exc:
            elapsed = (time.perf_counter() - t0) * 1000.0
            partial = collector.slice_from(start_idx)
            entry = _build_trace(
                step_name,
                started_at,
                elapsed,
                partial,
                status="error",
                error_code=type(exc).__name__,
            )
            traces.append(entry)
            _apply_step_span_attributes(span, entry)
            raise

        elapsed = (time.perf_counter() - t0) * 1000.0
        entry = _build_trace(step_name, started_at, elapsed, responses)
        traces.append(entry)
        _apply_step_span_attributes(span, entry)
        return output


def _record_skipped_step(step_name: str, traces: list[TraceEntry]) -> None:
    """Record a skipped step in both TraceEntry list and OpenTelemetry spans."""
    now = utc_now()
    entry = _build_trace(step_name, now, 0.0, [], status="skipped")
    traces.append(entry)
    tracer = get_tracer()
    with tracer.start_as_current_span(f"pipeline.step.{step_name}") as span:
        _apply_step_span_attributes(span, entry)


def run_pipeline(
    file_bytes: bytes,
    intake: Intake,
    pack: Pack,
    llm: LLMClient,
    retriever: RuleRetriever | None = None,
    *,
    max_concurrency: int = 4,
) -> PipelineRunResult:
    """Execute all eight pipeline steps in order inside a single OpenTelemetry trace."""
    active_retriever = retriever if retriever is not None else create_retriever(pack)
    collector = UsageCollectorLLM(llm)
    traces: list[TraceEntry] = []
    decisions: list[Decision] = []
    tracer = get_tracer()
    t0 = time.perf_counter()

    with tracer.start_as_current_span("pipeline.scan") as root_span:
        root_span.set_attribute("jurisdiction", intake.state)
        root_span.set_attribute("stage", intake.stage)
        root_span.set_attribute("perspective", intake.perspective)
        root_span.set_attribute("language", intake.language)
        try:
            # 1. Ingest
            document = _run_code_step("ingest", lambda: ingest(file_bytes), traces)

            # 2. Plan
            plan = _run_llm_step(
                "plan", lambda: plan_scan(document, intake, pack, collector), traces, collector
            )

            if not plan.is_target_contract:
                # Non-target documents (e.g. invoices or offer letters) are flagged at Plan
                # and escalated without running contract-clause extraction or rule checks.
                for skipped_step in ("extract", "analyse", "self_check", "score"):
                    _record_skipped_step(skipped_step, traces)
                clauses = []
                checked = []
            else:
                # 3. Extract
                clauses = _run_llm_step(
                    "extract",
                    lambda: extract_clauses(document, plan, pack, collector),
                    traces,
                    collector,
                )
                decisions.extend(
                    Decision(
                        stage="extract",
                        reason="clause_extracted",
                        clause_type=clause.clause_type,
                        kept=True,
                    )
                    for clause in clauses
                )

                # 4. Analyse
                findings = _run_llm_step(
                    "analyse",
                    lambda: analyse_clauses(
                        clauses,
                        plan,
                        intake,
                        pack,
                        active_retriever,
                        collector,
                        document_header=document.text[:500],
                        max_concurrency=max_concurrency,
                        decisions=decisions,
                    ),
                    traces,
                    collector,
                )

                # 5. Self-check (runs before Score so the result can count as evidence)
                checked_unscored = _run_llm_step(
                    "self_check",
                    lambda: self_check_findings(
                        findings,
                        document,
                        plan,
                        pack,
                        collector,
                        clauses=clauses,
                        max_concurrency=max_concurrency,
                        decisions=decisions,
                    ),
                    traces,
                    collector,
                )

                # 6. Score
                checked = _run_code_step(
                    "score", lambda: score_findings(checked_unscored, pack), traces
                )

            # 7. Escalate
            escalated, warnings = _run_code_step(
                "escalate",
                lambda: escalate_findings(
                    checked,
                    plan,
                    document,
                    pack,
                    clause_count=len(clauses) if plan.is_target_contract else None,
                ),
                traces,
            )

            # 8. Output
            scan_result = _run_llm_step(
                "output",
                lambda: build_output(
                    document, plan, intake, clauses, escalated, warnings, pack, collector
                ),
                traces,
                collector,
            )
        except PipelineError as exc:
            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            _attach_root_usage(root_span, traces)
            root_span.set_attribute("duration_ms", elapsed_ms)
            root_span.set_attribute("outcome", "error")
            root_span.set_attribute("error_code", exc.code)
            root_span.set_status(Status(StatusCode.ERROR, exc.code))
            raise
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            _attach_root_usage(root_span, traces)
            root_span.set_attribute("duration_ms", elapsed_ms)
            root_span.set_attribute("outcome", "error")
            root_span.set_attribute("error_code", type(exc).__name__)
            root_span.set_status(Status(StatusCode.ERROR, type(exc).__name__))
            raise

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        _attach_root_usage(root_span, traces)
        root_span.set_attribute("duration_ms", elapsed_ms)
        root_span.set_attribute("outcome", "ok")
        root_span.set_attribute("issue_count", len(scan_result.potential_issues))

    return PipelineRunResult(result=scan_result, traces=traces, decisions=decisions)
