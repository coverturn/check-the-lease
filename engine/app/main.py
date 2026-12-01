"""FastAPI HTTP interface for the Check the Lease 2.0 engine."""

from __future__ import annotations

import asyncio
import logging
import os
import sys
import threading
import time
from typing import Annotated, Any

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from opentelemetry.trace import Status, StatusCode
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from engine.app.security import (
    DEFAULT_MAX_CONCURRENT_SCANS,
    DEFAULT_RATE_LIMIT_MAX_REQUESTS,
    DEFAULT_RATE_LIMIT_WINDOW_SECONDS,
    DEFAULT_SCAN_RATE_LIMIT_MAX_REQUESTS,
    MAX_ASK_REQUEST_BYTES,
    MAX_SCAN_REQUEST_BYTES,
    BodySizeLimitMiddleware,
    IPRateLimiter,
    content_length_exceeds,
    extract_client_ip,
    get_allowed_origins,
    get_engine_shared_key,
    is_cloud_run,
    verify_engine_key,
)
from engine.db.spend import (
    SpendTracker,
    create_spend_tracker,
    get_daily_spend_cap_usd,
)
from engine.llm import (
    GroqLLM,
    LLMClient,
    LLMProviderError,
    LLMRateLimitError,
    UsageCollectorLLM,
)
from engine.packs import Pack, PackLoadError, load_pack
from engine.pipeline import (
    AskRequest,
    Intake,
    PipelineError,
    answer_question,
    run_pipeline,
)
from engine.retrieval import RuleRetriever, create_retriever
from engine.tracing import (
    configure_logging,
    configure_tracing,
    flush_tracing,
    get_tracer,
)

logger = logging.getLogger(__name__)

BUSY_MESSAGE = "Check the Lease is busy right now. Please try again in about a minute."
UNAVAILABLE_MESSAGE = (
    "The analysis service is temporarily unavailable. Please try again in a moment."
)


def _error_response(
    status_code: int,
    message: str,
    code: str,
    *,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    """Build a uniform, user-safe JSON error response."""
    return JSONResponse(
        status_code=status_code,
        content={"error": message, "code": code},
        headers=headers,
    )


def _parse_intake(
    intake_json: str | None,
    state: str | None,
    stage: str,
    perspective: str,
    is_parent: bool,
    receives_housing_aid: bool,
    is_student: bool,
    reviewing_for_someone_else: bool,
    language: str,
) -> Intake:
    """Parse intake from either a JSON form field or individual multipart fields."""
    if intake_json is not None and intake_json.strip():
        return Intake.model_validate_json(intake_json)
    if not state or not state.strip():
        raise ValueError("Missing required field: state")
    return Intake.model_validate(
        {
            "state": state.strip(),
            "stage": stage,
            "perspective": perspective,
            "is_parent": is_parent,
            "receives_housing_aid": receives_housing_aid,
            "is_student": is_student,
            "reviewing_for_someone_else": reviewing_for_someone_else,
            "language": language,
        }
    )


def _rate_limit_window() -> float:
    return float(
        os.environ.get("RATE_LIMIT_WINDOW_SECONDS", str(DEFAULT_RATE_LIMIT_WINDOW_SECONDS))
    )


def _build_default_rate_limiter() -> IPRateLimiter:
    """Limiter for the cheap question route."""
    max_req = int(os.environ.get("RATE_LIMIT_MAX_REQUESTS", str(DEFAULT_RATE_LIMIT_MAX_REQUESTS)))
    return IPRateLimiter(max_requests=max_req, window_seconds=_rate_limit_window())


def _build_default_scan_rate_limiter() -> IPRateLimiter:
    """Limiter for scans, which cost far more than a question, so it is stricter."""
    max_req = int(
        os.environ.get("SCAN_RATE_LIMIT_MAX_REQUESTS", str(DEFAULT_SCAN_RATE_LIMIT_MAX_REQUESTS))
    )
    return IPRateLimiter(max_requests=max_req, window_seconds=_rate_limit_window())


def _max_concurrent_scans() -> int:
    return max(1, int(os.environ.get("MAX_CONCURRENT_SCANS", str(DEFAULT_MAX_CONCURRENT_SCANS))))


def create_app(
    *,
    pack: Pack | None = None,
    llm: LLMClient | None = None,
    retriever: RuleRetriever | None = None,
    rate_limiter: IPRateLimiter | None = None,
    scan_rate_limiter: IPRateLimiter | None = None,
    spend_tracker: SpendTracker | None = None,
    engine_key: str | None = None,
    daily_spend_cap_usd: float | None = None,
    fail_closed_auth: bool | None = None,
    fail_closed_spend: bool | None = None,
    max_concurrent_scans: int | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application.

    CORS is closed by default unless ``ALLOWED_ORIGINS`` is explicitly set.
    ``/healthz`` remains open; all ``/v1/*`` endpoints enforce ``X-Engine-Key``
    when configured (or always on Cloud Run), per-IP rate limits, request size
    limits, and the database-backed daily spending cap.

    A scan and a question both run in a worker thread, so one slow request
    does not stop the server answering others. ``rate_limiter`` alone, when
    given, covers both routes (kept for callers that pass one limiter).
    """
    application = FastAPI(title="Check the Lease Engine", version="2.0.0")
    application.add_middleware(
        BodySizeLimitMiddleware,
        limits={"/v1/scans": MAX_SCAN_REQUEST_BYTES, "/v1/ask": MAX_ASK_REQUEST_BYTES},
        default_limit=MAX_ASK_REQUEST_BYTES,
    )

    allowed_origins = get_allowed_origins()
    if allowed_origins:
        application.add_middleware(
            CORSMiddleware,
            allow_origins=allowed_origins,
            allow_methods=["GET", "POST"],
            allow_headers=["Content-Type", "X-Engine-Key"],
        )

    cache_lock = threading.Lock()
    cached_pack: list[Pack | None] = [pack]
    cached_llm: list[LLMClient | None] = [llm]
    cached_retriever: list[RuleRetriever | None] = [retriever]
    cached_spend_tracker: list[SpendTracker | None] = [spend_tracker]
    spend_tracker_initialized: list[bool] = [spend_tracker is not None]
    ask_limiter = rate_limiter if rate_limiter is not None else _build_default_rate_limiter()
    if scan_rate_limiter is not None:
        scan_limiter = scan_rate_limiter
    elif rate_limiter is not None:
        scan_limiter = rate_limiter
    else:
        scan_limiter = _build_default_scan_rate_limiter()
    scan_slots = asyncio.Semaphore(
        max_concurrent_scans if max_concurrent_scans is not None else _max_concurrent_scans()
    )

    def get_pack() -> Pack:
        if cached_pack[0] is None:
            with cache_lock:
                if cached_pack[0] is None:
                    cached_pack[0] = load_pack()
        assert cached_pack[0] is not None
        return cached_pack[0]

    def get_llm() -> LLMClient:
        if cached_llm[0] is None:
            with cache_lock:
                if cached_llm[0] is None:
                    cached_llm[0] = GroqLLM()
        assert cached_llm[0] is not None
        return cached_llm[0]

    def get_retriever(active_pack: Pack) -> RuleRetriever:
        if cached_retriever[0] is None:
            with cache_lock:
                if cached_retriever[0] is None:
                    cached_retriever[0] = create_retriever(active_pack)
        assert cached_retriever[0] is not None
        return cached_retriever[0]

    def get_spend_tracker() -> SpendTracker | None:
        if not spend_tracker_initialized[0]:
            with cache_lock:
                if not spend_tracker_initialized[0]:
                    cached_spend_tracker[0] = create_spend_tracker()
                    spend_tracker_initialized[0] = True
        return cached_spend_tracker[0]

    def _check_access_and_limits(
        request: Request,
        *,
        max_bytes: int,
        limiter: IPRateLimiter,
    ) -> JSONResponse | None:
        """Run the cheap checks first, and the database read last.

        This function reads the database, so callers run it in a worker thread.
        """
        expected_key = engine_key if engine_key is not None else get_engine_shared_key()
        require_key = fail_closed_auth if fail_closed_auth is not None else is_cloud_run()
        provided_key = request.headers.get("x-engine-key")
        if not verify_engine_key(provided_key, expected_key, fail_closed=require_key):
            return _error_response(401, "Unauthorized.", "UNAUTHORIZED")

        if content_length_exceeds(request, max_bytes):
            return _error_response(413, "Request body is too large.", "REQUEST_TOO_LARGE")

        client_ip = extract_client_ip(request)
        if not limiter.allow(client_ip):
            logger.warning("Per-IP rate limit exceeded on %s", request.url.path)
            return _error_response(429, BUSY_MESSAGE, "RATE_LIMITED", headers={"Retry-After": "60"})

        cap = (
            daily_spend_cap_usd
            if daily_spend_cap_usd is not None
            else get_daily_spend_cap_usd()
        )
        if cap is None:
            return None

        # With a cap configured, a deployed service must be able to read today's
        # spend. If it cannot, it refuses work instead of spending blind.
        spend_must_be_known = (
            fail_closed_spend if fail_closed_spend is not None else is_cloud_run()
        )
        try:
            tracker = get_spend_tracker()
            if tracker is None:
                if spend_must_be_known:
                    logger.error(
                        "Daily spend cap is set but no spend tracker is available",
                        extra={"event": "spend_cap_unavailable", "route": request.url.path},
                    )
                    return _error_response(
                        503,
                        UNAVAILABLE_MESSAGE,
                        "SPEND_CAP_UNAVAILABLE",
                        headers={"Retry-After": "60"},
                    )
                return None
            if tracker.is_cap_reached(cap):
                logger.warning("Daily spending cap reached on %s", request.url.path)
                return _error_response(
                    429,
                    BUSY_MESSAGE,
                    "DAILY_SPEND_CAP_REACHED",
                    headers={"Retry-After": "3600"},
                )
        except Exception as exc:
            logger.error(
                "Failed to read daily spend from database",
                extra={
                    "event": "spend_cap_unavailable",
                    "route": request.url.path,
                    "error_code": type(exc).__name__,
                },
            )
            if spend_must_be_known:
                return _error_response(
                    503,
                    UNAVAILABLE_MESSAGE,
                    "SPEND_CAP_UNAVAILABLE",
                    headers={"Retry-After": "60"},
                )

        return None

    @application.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request, _exc: RequestValidationError
    ) -> JSONResponse:
        return _error_response(
            400,
            "The request is missing required fields or has an invalid format.",
            "INVALID_REQUEST",
        )

    @application.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
        logger.error(
            "Unhandled error in engine API",
            extra={"event": "unhandled_error", "error_code": type(exc).__name__},
        )
        return _error_response(500, UNAVAILABLE_MESSAGE, "INTERNAL_ERROR")

    @application.get("/healthz")
    @application.get("/health")
    def healthz() -> dict[str, bool]:
        """Return a simple liveness indicator (intentionally open).

        Exposes both ``/healthz`` (for local/Docker checks per SPEC.md §9) and
        ``/health`` because Google Front End intercepts ``/healthz`` on ``*.run.app``.
        """
        return {"ok": True}

    @application.get("/v1/coverage")
    def coverage() -> JSONResponse:
        """Return per-jurisdiction rule verification counts and last check date."""
        try:
            active_pack = get_pack()
        except PackLoadError:
            return _error_response(
                500, "The analysis service is not configured properly.", "PACK_LOAD_ERROR"
            )

        totals = {
            "total_rules": 0,
            "active_rules": 0,
            "confirmed": 0,
            "not_confirmed": 0,
            "retired": 0,
            "verified": 0,
            "corrected": 0,
            "unverified": 0,
            "superseded": 0,
            "due_for_recheck": 0,
        }
        jurisdictions_payload: list[dict[str, Any]] = []

        for code in sorted(active_pack.config.jurisdictions):
            rules = active_pack.rules.get(code, [])
            confirmed = sum(1 for r in rules if r.is_confirmed)
            retired_count = sum(1 for r in rules if r.is_inactive)
            not_confirmed = len(rules) - confirmed - retired_count
            verified = sum(1 for r in rules if r.verification.status == "verified")
            corrected = sum(1 for r in rules if r.verification.status == "corrected")
            unverified = sum(1 for r in rules if r.verification.status == "unverified")
            superseded = sum(1 for r in rules if r.verification.status == "superseded")
            active_count = sum(1 for r in rules if not r.is_inactive)
            due_for_recheck = sum(1 for r in rules if r.is_stale())
            checked_dates = [
                r.effective_last_checked
                for r in rules
                if r.is_confirmed and r.effective_last_checked is not None
            ]
            last_checked = max(checked_dates).isoformat() if checked_dates else None

            totals["total_rules"] += len(rules)
            totals["active_rules"] += active_count
            totals["confirmed"] += confirmed
            totals["not_confirmed"] += not_confirmed
            totals["retired"] += retired_count
            totals["verified"] += verified
            totals["corrected"] += corrected
            totals["unverified"] += unverified
            totals["superseded"] += superseded
            totals["due_for_recheck"] += due_for_recheck

            jurisdictions_payload.append(
                {
                    "code": code,
                    "name": active_pack.jurisdiction_name(code),
                    "total_rules": len(rules),
                    "active_rules": active_count,
                    "confirmed": confirmed,
                    "not_confirmed": not_confirmed,
                    "retired": retired_count,
                    "verified": verified,
                    "corrected": corrected,
                    "unverified": unverified,
                    "superseded": superseded,
                    "due_for_recheck": due_for_recheck,
                    "last_checked": last_checked,
                }
            )

        return JSONResponse(
            content={
                "pack_id": active_pack.config.id,
                "pack_version": active_pack.version_tag(),
                "jurisdiction_count": len(jurisdictions_payload),
                "totals": totals,
                "jurisdictions": jurisdictions_payload,
            }
        )

    @application.post("/v1/scans")
    async def create_scan(
        request: Request,
        file: Annotated[UploadFile | None, File()] = None,
        intake: Annotated[str | None, Form()] = None,
        state: Annotated[str | None, Form()] = None,
        stage: Annotated[str, Form()] = "before",
        perspective: Annotated[str, Form()] = "renter",
        is_parent: Annotated[bool, Form()] = False,
        receives_housing_aid: Annotated[bool, Form()] = False,
        is_student: Annotated[bool, Form()] = False,
        reviewing_for_someone_else: Annotated[bool, Form()] = False,
        language: Annotated[str, Form()] = "en",
    ) -> JSONResponse:
        """Accept a contract file plus intake fields and return the scan result JSON."""
        blocked = await run_in_threadpool(
            _check_access_and_limits,
            request,
            max_bytes=MAX_SCAN_REQUEST_BYTES,
            limiter=scan_limiter,
        )
        if blocked is not None:
            return blocked

        if file is None:
            return _error_response(400, "No file was uploaded.", "MISSING_FILE")

        try:
            parsed_intake = _parse_intake(
                intake,
                state,
                stage,
                perspective,
                is_parent,
                receives_housing_aid,
                is_student,
                reviewing_for_someone_else,
                language,
            )
        except (ValueError, ValidationError):
            return _error_response(400, "Invalid intake fields.", "INVALID_INTAKE")

        try:
            active_pack_for_check = get_pack()
        except PackLoadError:
            logger.error(
                "Pack configuration error during scan",
                extra={
                    "event": "scan_error",
                    "route": "/v1/scans",
                    "error_code": "PACK_LOAD_ERROR",
                },
            )
            return _error_response(
                500, "The analysis service is not configured properly.", "PACK_LOAD_ERROR"
            )
        if active_pack_for_check.resolve_jurisdiction(parsed_intake.state) is None:
            return _error_response(
                400,
                "This state or territory is not supported by the loaded rule pack.",
                "UNKNOWN_JURISDICTION",
            )

        file_bytes = await file.read()
        if len(file_bytes) > MAX_SCAN_REQUEST_BYTES:
            return _error_response(413, "Request body is too large.", "REQUEST_TOO_LARGE")

        if scan_slots.locked():
            logger.warning(
                "All scan slots are in use",
                extra={"event": "scan_error", "route": "/v1/scans", "error_code": "SERVER_BUSY"},
            )
            return _error_response(429, BUSY_MESSAGE, "SERVER_BUSY", headers={"Retry-After": "30"})

        scan_collector = UsageCollectorLLM(get_llm())

        def _record_collected_spend(route: str, collector: UsageCollectorLLM) -> None:
            recorded = collector.responses
            if not recorded:
                return
            tracker = get_spend_tracker()
            if tracker is None:
                return
            p_tok = sum(r.prompt_tokens for r in recorded)
            c_tok = sum(r.completion_tokens for r in recorded)
            r_costs = [r.cost_usd for r in recorded if r.cost_usd is not None]
            t_cost = round(sum(r_costs), 8) if r_costs else 0.0
            m_name = next((r.model for r in recorded if r.model), None)
            tracker.record_usage(
                route=route,
                model=m_name,
                prompt_tokens=p_tok,
                completion_tokens=c_tok,
                cost_usd=t_cost,
            )

        def _run_scan() -> Any:
            active_pack = get_pack()
            active_retriever = get_retriever(active_pack)
            return run_pipeline(
                file_bytes,
                parsed_intake,
                active_pack,
                scan_collector,
                retriever=active_retriever,
            )

        t0 = time.perf_counter()
        try:
            async with scan_slots:
                run_result = await run_in_threadpool(_run_scan)
        except PackLoadError:
            logger.error(
                "Pack configuration error during scan",
                extra={
                    "event": "scan_error",
                    "route": "/v1/scans",
                    "error_code": "PACK_LOAD_ERROR",
                },
            )
            return _error_response(
                500, "The analysis service is not configured properly.", "PACK_LOAD_ERROR"
            )
        except PipelineError as exc:
            try:
                await run_in_threadpool(_record_collected_spend, "/v1/scans", scan_collector)
            except Exception:
                logger.error(
                    "Failed to record partial scan spend in database",
                    extra={"event": "spend_record_error", "route": "/v1/scans"},
                )
            logger.warning(
                "Scan failed with pipeline error",
                extra={
                    "event": "scan_error",
                    "route": "/v1/scans",
                    "status_code": exc.http_status,
                    "error_code": exc.code,
                },
            )
            return _error_response(exc.http_status, exc.user_message, exc.code)
        except LLMRateLimitError:
            try:
                await run_in_threadpool(_record_collected_spend, "/v1/scans", scan_collector)
            except Exception:
                logger.error(
                    "Failed to record partial scan spend in database",
                    extra={"event": "spend_record_error", "route": "/v1/scans"},
                )
            logger.warning(
                "Scan rate limited by model provider",
                extra={"event": "scan_error", "route": "/v1/scans", "error_code": "RATE_LIMITED"},
            )
            return _error_response(429, BUSY_MESSAGE, "RATE_LIMITED", headers={"Retry-After": "60"})
        except LLMProviderError as exc:
            try:
                await run_in_threadpool(_record_collected_spend, "/v1/scans", scan_collector)
            except Exception:
                logger.error(
                    "Failed to record partial scan spend in database",
                    extra={"event": "spend_record_error", "route": "/v1/scans"},
                )
            logger.error(
                "Model provider failed during scan",
                extra={
                    "event": "scan_error",
                    "route": "/v1/scans",
                    "status_code": exc.status_code,
                    "error_code": "PROVIDER_UNAVAILABLE",
                },
            )
            return _error_response(502, UNAVAILABLE_MESSAGE, "PROVIDER_UNAVAILABLE")

        duration_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        prompt_tokens = sum(t.prompt_tokens for t in run_result.traces)
        completion_tokens = sum(t.completion_tokens for t in run_result.traces)
        total_tokens = sum(t.total_tokens for t in run_result.traces)
        model_calls = sum(t.model_calls for t in run_result.traces)
        costs = [t.cost_usd for t in run_result.traces if t.cost_usd is not None]
        total_cost = round(sum(costs), 8) if costs else 0.0
        model_name = next((t.model for t in run_result.traces if t.model), None)

        try:
            await run_in_threadpool(_record_collected_spend, "/v1/scans", scan_collector)
        except Exception:
            logger.error(
                "Failed to record scan spend in database",
                extra={"event": "spend_record_error", "route": "/v1/scans"},
            )

        logger.info(
            "Scan completed",
            extra={
                "event": "scan_completed",
                "route": "/v1/scans",
                "status_code": 200,
                "jurisdiction": parsed_intake.state,
                "duration_ms": duration_ms,
                "model": model_name or "none",
                "model_calls": model_calls,
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "total_tokens": total_tokens,
                "cost_usd": total_cost,
                "issue_count": len(run_result.result.potential_issues),
                "outcome": "ok",
            },
        )
        if is_cloud_run():
            flush_tracing()

        payload: dict[str, Any] = run_result.result.model_dump(mode="json")
        return JSONResponse(status_code=200, content=payload)

    @application.post("/v1/ask")
    async def ask_question(request: Request) -> JSONResponse:
        """Answer a state-law question strictly from retrieved rules and statute passages.

        The question text is never logged and never stored.
        """
        blocked = await run_in_threadpool(
            _check_access_and_limits,
            request,
            max_bytes=MAX_ASK_REQUEST_BYTES,
            limiter=ask_limiter,
        )
        if blocked is not None:
            return blocked

        raw_body = await request.body()
        if len(raw_body) > MAX_ASK_REQUEST_BYTES:
            return _error_response(413, "Request body is too large.", "REQUEST_TOO_LARGE")

        try:
            body = AskRequest.model_validate_json(raw_body)
        except (ValueError, ValidationError):
            return _error_response(400, "Invalid question payload.", "INVALID_REQUEST")

        try:
            active_pack_for_check = get_pack()
        except PackLoadError:
            logger.error(
                "Pack configuration error during ask",
                extra={
                    "event": "ask_error",
                    "route": "/v1/ask",
                    "error_code": "PACK_LOAD_ERROR",
                },
            )
            return _error_response(
                500, "The analysis service is not configured properly.", "PACK_LOAD_ERROR"
            )
        if active_pack_for_check.resolve_jurisdiction(body.state) is None:
            return _error_response(
                400,
                "This state or territory is not supported by the loaded rule pack.",
                "UNKNOWN_JURISDICTION",
            )

        t0 = time.perf_counter()
        ask_collector = UsageCollectorLLM(get_llm())

        def _record_ask_spend() -> None:
            recorded = ask_collector.responses
            if not recorded:
                return
            tracker = get_spend_tracker()
            if tracker is None:
                return
            p_tok = sum(r.prompt_tokens for r in recorded)
            c_tok = sum(r.completion_tokens for r in recorded)
            r_costs = [r.cost_usd for r in recorded if r.cost_usd is not None]
            t_cost = round(sum(r_costs), 8) if r_costs else 0.0
            m_name = next((r.model for r in recorded if r.model), None)
            tracker.record_usage(
                route="/v1/ask",
                model=m_name,
                prompt_tokens=p_tok,
                completion_tokens=c_tok,
                cost_usd=t_cost,
            )

        tracer = get_tracer()
        with tracer.start_as_current_span("pipeline.ask") as ask_span:
            ask_span.set_attribute("jurisdiction", body.state)
            ask_span.set_attribute("language", body.language)
            try:

                def _run_ask() -> Any:
                    active_pack = get_pack()
                    active_retriever = get_retriever(active_pack)
                    return answer_question(body, active_pack, active_retriever, ask_collector)

                response = await run_in_threadpool(_run_ask)
            except PackLoadError:
                ask_span.set_attribute("outcome", "error")
                ask_span.set_attribute("error_code", "PACK_LOAD_ERROR")
                ask_span.set_status(Status(StatusCode.ERROR, "PACK_LOAD_ERROR"))
                logger.error(
                    "Pack configuration error during ask",
                    extra={
                        "event": "ask_error",
                        "route": "/v1/ask",
                        "error_code": "PACK_LOAD_ERROR",
                    },
                )
                return _error_response(
                    500, "The analysis service is not configured properly.", "PACK_LOAD_ERROR"
                )
            except PipelineError as exc:
                try:
                    await run_in_threadpool(_record_ask_spend)
                except Exception:
                    logger.error(
                        "Failed to record partial ask spend in database",
                        extra={"event": "spend_record_error", "route": "/v1/ask"},
                    )
                ask_span.set_attribute("outcome", "error")
                ask_span.set_attribute("error_code", exc.code)
                ask_span.set_status(Status(StatusCode.ERROR, exc.code))
                return _error_response(exc.http_status, exc.user_message, exc.code)
            except LLMRateLimitError:
                try:
                    await run_in_threadpool(_record_ask_spend)
                except Exception:
                    logger.error(
                        "Failed to record partial ask spend in database",
                        extra={"event": "spend_record_error", "route": "/v1/ask"},
                    )
                ask_span.set_attribute("outcome", "error")
                ask_span.set_attribute("error_code", "RATE_LIMITED")
                ask_span.set_status(Status(StatusCode.ERROR, "RATE_LIMITED"))
                logger.warning(
                    "Ask request rate limited by model provider",
                    extra={"event": "ask_error", "route": "/v1/ask", "error_code": "RATE_LIMITED"},
                )
                return _error_response(
                    429, BUSY_MESSAGE, "RATE_LIMITED", headers={"Retry-After": "60"}
                )
            except LLMProviderError as exc:
                try:
                    await run_in_threadpool(_record_ask_spend)
                except Exception:
                    logger.error(
                        "Failed to record partial ask spend in database",
                        extra={"event": "spend_record_error", "route": "/v1/ask"},
                    )
                ask_span.set_attribute("outcome", "error")
                ask_span.set_attribute("error_code", "PROVIDER_UNAVAILABLE")
                ask_span.set_status(Status(StatusCode.ERROR, "PROVIDER_UNAVAILABLE"))
                logger.error(
                    "Model provider failed during ask",
                    extra={
                        "event": "ask_error",
                        "route": "/v1/ask",
                        "status_code": exc.status_code,
                        "error_code": "PROVIDER_UNAVAILABLE",
                    },
                )
                return _error_response(502, UNAVAILABLE_MESSAGE, "PROVIDER_UNAVAILABLE")

            try:
                await run_in_threadpool(_record_ask_spend)
            except Exception:
                logger.error(
                    "Failed to record ask spend in database",
                    extra={"event": "spend_record_error", "route": "/v1/ask"},
                )

            duration_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            ask_span.set_attribute("duration_ms", duration_ms)
            ask_span.set_attribute("outcome", "ok")
            ask_span.set_attribute("answered", response.answered)
            ask_span.set_attribute("citation_count", len(response.citations))

        logger.info(
            "Ask completed",
            extra={
                "event": "ask_completed",
                "route": "/v1/ask",
                "status_code": 200,
                "jurisdiction": body.state,
                "duration_ms": duration_ms,
                "answered": response.answered,
                "citation_count": len(response.citations),
                "outcome": "ok",
            },
        )
        if is_cloud_run():
            flush_tracing()

        return JSONResponse(status_code=200, content=response.model_dump(mode="json"))

    return application


configure_logging()
if "pytest" not in sys.modules and "PYTEST_CURRENT_TEST" not in os.environ:
    configure_tracing()

app = create_app()
