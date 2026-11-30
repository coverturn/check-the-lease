"""Pipeline runner: executes all eight steps in order and collects trace entries."""

from __future__ import annotations

import time
from collections.abc import Callable
from datetime import datetime
from typing import Literal

from engine.llm.base import LLMClient, LLMResponse
from engine.packs.schema import Pack
from engine.pipeline.analyse import analyse_clauses
from engine.pipeline.errors import PipelineError
from engine.pipeline.escalate import escalate_findings
from engine.pipeline.extract import extract_clauses
from engine.pipeline.ingest import ingest
from engine.pipeline.models import Intake, PipelineRunResult
from engine.pipeline.output import build_output
from engine.pipeline.plan import plan_scan
from engine.pipeline.score import score_findings
from engine.pipeline.self_check import self_check_findings
from engine.retrieval import RuleRetriever, create_retriever
from engine.tracing.trace import TraceEntry, utc_now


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
    """Run a code-only step and append its trace entry."""
    started_at = utc_now()
    t0 = time.perf_counter()
    try:
        output = fn()
    except PipelineError as exc:
        elapsed = (time.perf_counter() - t0) * 1000.0
        traces.append(
            _build_trace(step_name, started_at, elapsed, [], status="error", error_code=exc.code)
        )
        raise
    except Exception:
        elapsed = (time.perf_counter() - t0) * 1000.0
        traces.append(
            _build_trace(
                step_name, started_at, elapsed, [], status="error", error_code="UNEXPECTED_ERROR"
            )
        )
        raise

    elapsed = (time.perf_counter() - t0) * 1000.0
    traces.append(_build_trace(step_name, started_at, elapsed, []))
    return output


def _run_llm_step[T](
    step_name: str,
    fn: Callable[[], tuple[T, list[LLMResponse]]],
    traces: list[TraceEntry],
) -> T:
    """Run a model-backed step and append its trace entry with token totals."""
    started_at = utc_now()
    t0 = time.perf_counter()
    try:
        output, responses = fn()
    except PipelineError as exc:
        elapsed = (time.perf_counter() - t0) * 1000.0
        traces.append(
            _build_trace(step_name, started_at, elapsed, [], status="error", error_code=exc.code)
        )
        raise
    except Exception as exc:
        elapsed = (time.perf_counter() - t0) * 1000.0
        traces.append(
            _build_trace(
                step_name,
                started_at,
                elapsed,
                [],
                status="error",
                error_code=type(exc).__name__,
            )
        )
        raise

    elapsed = (time.perf_counter() - t0) * 1000.0
    traces.append(_build_trace(step_name, started_at, elapsed, responses))
    return output


def run_pipeline(
    file_bytes: bytes,
    intake: Intake,
    pack: Pack,
    llm: LLMClient,
    retriever: RuleRetriever | None = None,
    *,
    max_concurrency: int = 4,
) -> PipelineRunResult:
    """Execute all eight pipeline steps in order and return the result and trace entries."""
    active_retriever = retriever if retriever is not None else create_retriever(pack)
    traces: list[TraceEntry] = []

    # 1. Ingest
    document = _run_code_step("ingest", lambda: ingest(file_bytes), traces)

    # 2. Plan
    plan = _run_llm_step("plan", lambda: plan_scan(document, intake, pack, llm), traces)

    if not plan.is_target_contract:
        # Non-target documents (e.g. invoices or offer letters) are flagged at Plan
        # and escalated without running contract-clause extraction or rule checks.
        now = utc_now()
        for skipped_step in ("extract", "analyse", "score", "self_check"):
            traces.append(_build_trace(skipped_step, now, 0.0, [], status="skipped"))
        clauses = []
        checked = []
    else:
        # 3. Extract
        clauses = _run_llm_step(
            "extract", lambda: extract_clauses(document, plan, pack, llm), traces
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
                llm,
                max_concurrency=max_concurrency,
            ),
            traces,
        )

        # 5. Score
        scored = _run_code_step("score", lambda: score_findings(findings, pack), traces)

        # 6. Self-check
        checked = _run_llm_step(
            "self_check",
            lambda: self_check_findings(
                scored,
                document,
                plan,
                pack,
                llm,
                clauses=clauses,
                max_concurrency=max_concurrency,
            ),
            traces,
        )

    # 7. Escalate
    escalated, warnings = _run_code_step(
        "escalate",
        lambda: escalate_findings(checked, plan, document, pack),
        traces,
    )

    # 8. Output
    scan_result = _run_llm_step(
        "output",
        lambda: build_output(document, plan, intake, clauses, escalated, warnings, pack, llm),
        traces,
    )

    return PipelineRunResult(result=scan_result, traces=traces)
