"""FastAPI HTTP interface for the Check the Lease 2.0 engine."""

from __future__ import annotations

import logging
from typing import Annotated, Any

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from engine.llm import GroqLLM, LLMClient, LLMProviderError, LLMRateLimitError
from engine.packs import Pack, PackLoadError, load_pack
from engine.pipeline import (
    AskRequest,
    Intake,
    PipelineError,
    answer_question,
    run_pipeline,
)
from engine.retrieval import RuleRetriever, create_retriever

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


def create_app(
    *,
    pack: Pack | None = None,
    llm: LLMClient | None = None,
    retriever: RuleRetriever | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application.

    ``pack``, ``llm``, and ``retriever`` can be injected directly in tests;
    otherwise they are loaded lazily from environment configuration on request.
    """
    application = FastAPI(title="Check the Lease Engine", version="2.0.0")
    cached_pack: list[Pack | None] = [pack]

    def get_pack() -> Pack:
        if cached_pack[0] is None:
            cached_pack[0] = load_pack()
        return cached_pack[0]

    def get_llm() -> LLMClient:
        if llm is not None:
            return llm
        return GroqLLM()

    def get_retriever(active_pack: Pack) -> RuleRetriever:
        if retriever is not None:
            return retriever
        return create_retriever(active_pack)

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
        logger.exception("Unhandled error in engine API: %s", type(exc).__name__)
        return _error_response(500, UNAVAILABLE_MESSAGE, "INTERNAL_ERROR")

    @application.get("/healthz")
    def healthz() -> dict[str, bool]:
        """Return a simple liveness indicator."""
        return {"ok": True}

    @application.post("/v1/scans")
    async def create_scan(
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

        file_bytes = await file.read()

        try:
            active_pack = get_pack()
            active_llm = get_llm()
            active_retriever = get_retriever(active_pack)
            run_result = run_pipeline(
                file_bytes, parsed_intake, active_pack, active_llm, retriever=active_retriever
            )
        except PackLoadError:
            logger.exception("Pack configuration error during scan")
            return _error_response(
                500, "The analysis service is not configured properly.", "PACK_LOAD_ERROR"
            )
        except PipelineError as exc:
            return _error_response(exc.http_status, exc.user_message, exc.code)
        except LLMRateLimitError:
            logger.warning("Scan rate limited by model provider")
            return _error_response(429, BUSY_MESSAGE, "RATE_LIMITED", headers={"Retry-After": "60"})
        except LLMProviderError as exc:
            logger.error(
                "Model provider failed during scan (status=%s): %s",
                exc.status_code,
                exc.detail or str(exc),
            )
            return _error_response(502, UNAVAILABLE_MESSAGE, "PROVIDER_UNAVAILABLE")

        payload: dict[str, Any] = run_result.result.model_dump(mode="json")
        return JSONResponse(status_code=200, content=payload)

    @application.post("/v1/ask")
    def ask_question(body: AskRequest) -> JSONResponse:
        """Answer a state-law question strictly from retrieved rules and statute passages.

        The question text is never logged and never stored.
        """
        try:
            active_pack = get_pack()
            active_llm = get_llm()
            active_retriever = get_retriever(active_pack)
            response = answer_question(body, active_pack, active_retriever, active_llm)
        except PackLoadError:
            logger.exception("Pack configuration error during ask")
            return _error_response(
                500, "The analysis service is not configured properly.", "PACK_LOAD_ERROR"
            )
        except PipelineError as exc:
            return _error_response(exc.http_status, exc.user_message, exc.code)
        except LLMRateLimitError:
            logger.warning("Ask request rate limited by model provider")
            return _error_response(429, BUSY_MESSAGE, "RATE_LIMITED", headers={"Retry-After": "60"})
        except LLMProviderError as exc:
            logger.error(
                "Model provider failed during ask (status=%s): %s",
                exc.status_code,
                exc.detail or str(exc),
            )
            return _error_response(502, UNAVAILABLE_MESSAGE, "PROVIDER_UNAVAILABLE")

        return JSONResponse(status_code=200, content=response.model_dump(mode="json"))

    return application


app = create_app()
