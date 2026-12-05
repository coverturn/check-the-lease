"""Dedicated scan-path hardening tests covering every safety invariant.

1. Reject oversized files and wrong types BEFORE parsing begins.
2. PDF and DOCX parsing enforce BOTH a time limit and a page limit.
3. Clear error codes/messages for scanned (image-only) and empty documents.
4. Per-client request rate limit returning 429 with Retry-After.
5. Timeouts and one retry around every model call, reporting provider errors separately
   from internal/pipeline errors.
6. Zero lease text, uploaded filename, or personal data in any log line, trace, or error.
"""

from __future__ import annotations

import importlib
import io
import logging
import subprocess
import zipfile
from pathlib import Path
from typing import Any

import docx
import httpx
import pypdf
import pytest
from fastapi.testclient import TestClient

from engine.app.main import create_app
from engine.app.security import IPRateLimiter
from engine.llm import FakeLLM, GroqLLM, LLMProviderError, Message
from engine.packs import load_pack
from engine.pipeline import IngestError, Intake, ingest, run_pipeline
from engine.pipeline.limits import DocumentLimits
from engine.tracing.logging import JsonLogFormatter

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_DIR = REPO_ROOT / "packs" / "sample"


def _make_blank_pdf(num_pages: int) -> bytes:
    """Create a minimal valid PDF with ``num_pages`` blank (image-only/no-text) pages."""
    writer = pypdf.PdfWriter()
    for _ in range(num_pages):
        writer.add_blank_page(width=612, height=792)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _make_docx_bytes(paragraphs: list[str], *, page_breaks: int = 0) -> bytes:
    """Create a minimal valid DOCX in memory with optional explicit page breaks."""
    doc = docx.Document()
    for para in paragraphs:
        doc.add_paragraph(para)
    for _ in range(page_breaks):
        doc.add_page_break()
        doc.add_paragraph("Additional page clause text for testing page limits.")
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def test_oversized_and_wrong_file_types_rejected_before_parsing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Neither oversized uploads nor unsupported file types may ever spawn the parser."""

    def _forbid_parser(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("Parser subprocess must NOT be invoked for rejected uploads")

    ingest_mod = importlib.import_module("engine.pipeline.ingest")
    monkeypatch.setattr(ingest_mod, "_run_parser_subprocess", _forbid_parser)

    small_limit = DocumentLimits(max_file_bytes=64)
    with pytest.raises(IngestError) as exc_size:
        ingest(b"%PDF-1.4 " + b"x" * 100, limits=small_limit)
    assert exc_size.value.code == "FILE_TOO_LARGE"

    # Wrong types: PNG, ELF binary, Windows EXE, and a non-DOCX ZIP archive.
    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w") as zf:
        zf.writestr("readme.txt", "not a docx archive")
    wrong_payloads = [
        b"\x89PNG\r\n\x1a\n" + b"\x00" * 32,
        b"\x7fELF" + b"\x00" * 32,
        b"MZ" + b"\x90" * 32,
        zip_buf.getvalue(),
    ]
    for bad in wrong_payloads:
        with pytest.raises(IngestError) as exc_type:
            ingest(bad)
        assert exc_type.value.code == "UNSUPPORTED_FILE_TYPE"

    # Same pre-parse rejection through HTTP POST /v1/scans.
    pack = load_pack(SAMPLE_DIR)
    client = TestClient(create_app(pack=pack, llm=FakeLLM(responses=[])))
    resp = client.post(
        "/v1/scans",
        files={"file": ("photo.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR", "image/png")},
        data={"state": "CA"},
    )
    assert resp.status_code == 400
    assert resp.json()["code"] == "UNSUPPORTED_FILE_TYPE"

    # Oversized Content-Length rejected at middleware layer before parsing.
    monkeypatch.setattr("engine.app.main.MAX_FILE_BYTES", 32)
    resp_big = client.post(
        "/v1/scans",
        files={"file": ("huge.txt", b"A" * 64, "text/plain")},
        data={"state": "CA"},
    )
    assert resp_big.status_code == 413
    assert resp_big.json()["code"] == "FILE_TOO_LARGE"


def test_pdf_and_docx_enforce_page_limit_and_parse_time_limit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 1) PDF page limit (e.g. 5 pages with limit=3).
    pdf_5_pages = _make_blank_pdf(5)
    with pytest.raises(IngestError) as exc_pdf_pages:
        ingest(pdf_5_pages, limits=DocumentLimits(max_pdf_pages=3))
    assert exc_pdf_pages.value.code == "DOCUMENT_TOO_LONG"
    assert "5 pages" in exc_pdf_pages.value.user_message

    # 2) DOCX page limit (explicit page breaks > max_pdf_pages).
    docx_5_pages = _make_docx_bytes(["Page 1 residential lease text."], page_breaks=4)
    with pytest.raises(IngestError) as exc_docx_pages:
        ingest(docx_5_pages, limits=DocumentLimits(max_pdf_pages=3))
    assert exc_docx_pages.value.code == "DOCUMENT_TOO_LONG"

    # 3) Time limit enforced on BOTH PDF and DOCX parser subprocesses.
    def _timeout_run(*_args: Any, **_kwargs: Any) -> Any:
        raise subprocess.TimeoutExpired(cmd="parser", timeout=0.01)

    ingest_mod = importlib.import_module("engine.pipeline.ingest")
    monkeypatch.setattr(ingest_mod.subprocess, "run", _timeout_run)
    with pytest.raises(IngestError) as exc_pdf_to:
        ingest(_make_blank_pdf(1), limits=DocumentLimits(parse_timeout_seconds=0.01))
    assert exc_pdf_to.value.code == "PARSE_TIMEOUT"

    valid_docx = _make_docx_bytes(["Standard residential lease agreement clause."])
    with pytest.raises(IngestError) as exc_docx_to:
        ingest(valid_docx, limits=DocumentLimits(parse_timeout_seconds=0.01))
    assert exc_docx_to.value.code == "PARSE_TIMEOUT"


def test_clear_errors_for_scanned_and_empty_documents() -> None:
    # Scanned/image-only PDF (1 blank page with zero extractable text).
    scanned_pdf = _make_blank_pdf(1)
    with pytest.raises(IngestError) as exc_scan:
        ingest(scanned_pdf)
    assert exc_scan.value.code == "SCANNED_PDF"
    assert "scan" in exc_scan.value.user_message.lower()

    # Empty 0-byte file.
    with pytest.raises(IngestError) as exc_empty:
        ingest(b"")
    assert exc_empty.value.code == "EMPTY_FILE"

    # Whitespace-only text file.
    with pytest.raises(IngestError) as exc_ws:
        ingest(b"   \n\t\n  ")
    assert exc_ws.value.code == "EMPTY_FILE"

    # Empty DOCX (no readable text).
    empty_docx = _make_docx_bytes([])
    with pytest.raises(IngestError) as exc_docx:
        ingest(empty_docx)
    assert exc_docx.value.code == "EMPTY_DOCUMENT"


def test_per_client_rate_limit_returns_429_with_retry_after() -> None:
    pack = load_pack(SAMPLE_DIR)
    limiter = IPRateLimiter(max_requests=1, window_seconds=60.0)
    app = create_app(
        pack=pack,
        llm=FakeLLM(responses=[]),
        scan_rate_limiter=limiter,
    )
    client = TestClient(app)

    # First request from client A consumes its 1 slot (fails on empty file -> 400).
    r1 = client.post(
        "/v1/scans",
        files={"file": ("lease.txt", b"", "text/plain")},
        data={"state": "CA"},
        headers={"X-Forwarded-For": "203.0.113.10"},
    )
    assert r1.status_code == 400

    # Second request from same client IP gets 429 + Retry-After header.
    r2 = client.post(
        "/v1/scans",
        files={"file": ("lease.txt", b"", "text/plain")},
        data={"state": "CA"},
        headers={"X-Forwarded-For": "203.0.113.10"},
    )
    assert r2.status_code == 429
    assert r2.json()["code"] == "RATE_LIMITED"
    assert int(r2.headers["retry-after"]) > 0

    # A different client IP is unaffected by client A's rate limit.
    r3 = client.post(
        "/v1/scans",
        files={"file": ("lease.txt", b"", "text/plain")},
        data={"state": "CA"},
        headers={"X-Forwarded-For": "203.0.113.11"},
    )
    assert r3.status_code == 400


def test_model_call_timeout_single_retry_and_separate_provider_error_reporting() -> None:
    # 1) First call times out, GroqLLM retries once with timeout set, second call succeeds.
    seen_timeouts: list[Any] = []
    attempts = {"count": 0}

    def retry_then_ok(request: httpx.Request) -> httpx.Response:
        seen_timeouts.append(request.extensions.get("timeout"))
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise httpx.ReadTimeout("timed out")
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-oss-120b",
                "choices": [{"message": {"content": '{"ok": true}'}}],
                "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
            },
        )

    with httpx.Client(transport=httpx.MockTransport(retry_then_ok)) as hc:
        llm = GroqLLM(
            api_key="test-key",
            timeout=12.5,
            client=hc,
            provider_retry_backoff_seconds=0.0,
        )
        res = llm.complete([Message(role="user", content="ping")])
    assert attempts["count"] == 2
    assert res.text == '{"ok": true}'
    assert all(t is not None and t.get("read") == 12.5 for t in seen_timeouts)

    # 2) Persistent timeout exhausts the single retry (2 attempts) and raises LLMProviderError.
    fail_attempts = {"count": 0}

    def always_timeout(_request: httpx.Request) -> httpx.Response:
        fail_attempts["count"] += 1
        raise httpx.ReadTimeout("still timed out")

    with httpx.Client(transport=httpx.MockTransport(always_timeout)) as hc:
        llm_fail = GroqLLM(
            api_key="test-key",
            timeout=5.0,
            client=hc,
            provider_retry_backoff_seconds=0.0,
        )
        with pytest.raises(LLMProviderError):
            llm_fail.complete([Message(role="user", content="ping")])
    assert fail_attempts["count"] == 2

    # 3) API reports provider errors (502 PROVIDER_UNAVAILABLE) separately from our own
    #    pipeline validation errors (500 STEP_VALIDATION_ERROR).
    pack = load_pack(SAMPLE_DIR)
    lease = (
        "RESIDENTIAL LEASE AGREEMENT\n"
        "Property: 100 Market St, San Francisco, CA 94105.\n"
        "Monthly Rent: $2,500 per month.\n"
        "Security Deposit: $2,500 refundable within 21 days.\n"
    )

    class _ProviderDownLLM(FakeLLM):
        def complete(self, messages: list[Message], json_schema: dict[str, Any] | None = None):
            raise LLMProviderError("upstream timeout", status_code=504)

    resp_provider = TestClient(
        create_app(pack=pack, llm=_ProviderDownLLM(responses=[]))
    ).post(
        "/v1/scans",
        files={"file": ("lease.txt", lease.encode("utf-8"), "text/plain")},
        data={"state": "CA"},
    )
    assert resp_provider.status_code == 502
    assert resp_provider.json()["code"] == "PROVIDER_UNAVAILABLE"

    # Our own pipeline error (model returns non-JSON twice -> StepValidationError -> 500).
    resp_internal = TestClient(
        create_app(pack=pack, llm=FakeLLM(responses=["not json", "still not json"]))
    ).post(
        "/v1/scans",
        files={"file": ("lease.txt", lease.encode("utf-8"), "text/plain")},
        data={"state": "CA"},
    )
    assert resp_internal.status_code == 500
    assert resp_internal.json()["code"] == "STEP_VALIDATION_ERROR"


def test_no_lease_text_filename_or_personal_data_in_logs_traces_or_errors() -> None:
    """Plant markers in lease text, filename, and personal data; scan every log/trace/error."""
    lease_marker = "LEASE_BODY_MARKER_99182736"
    filename_marker = "FILENAME_SECRET_88273645.txt"
    personal_marker = "SSN_PERSONAL_MARKER_77364512"
    all_markers = (lease_marker, filename_marker, personal_marker)

    lease_text = (
        "RESIDENTIAL LEASE AGREEMENT\n"
        f"Tenant Name: Jane Doe ({personal_marker})\n"
        f"Property Address: 742 Secret Marker Way ({lease_marker}), Oakland, CA 94612.\n"
        "Monthly Rent: $2,200 due on the 1st of each month.\n"
        "Security Deposit: $2,200 held per California Civil Code.\n"
    )

    # Capture every log line formatted via JsonLogFormatter across root + engine loggers.
    captured_lines: list[str] = []

    class _CaptureHandler(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            captured_lines.append(JsonLogFormatter().format(record))

    handler = _CaptureHandler()
    engine_logger = logging.getLogger("engine")
    prev_level = engine_logger.level
    engine_logger.setLevel(logging.DEBUG)
    engine_logger.addHandler(handler)

    pack = load_pack(SAMPLE_DIR)

    def ok_llm(_messages: list[Message], schema: dict[str, Any] | None) -> dict[str, Any]:
        props = (schema or {}).get("properties", {})
        if "is_target_contract" in props:
            return {
                "is_target_contract": True,
                "detected_contract_type": "residential lease",
                "detected_jurisdiction": "CA",
                "clause_types": ["deposit"],
                "suspected_prompt_injection": False,
                "notes": "",
            }
        if "clauses" in props:
            return {
                "clauses": [
                    {
                        "clause_type": "deposit",
                        "label": "Security Deposit",
                        "value": "$2,200",
                        "original_quote": (
                            "Security Deposit: $2,200 held per California Civil Code."
                        ),
                    }
                ]
            }
        if "findings" in props:
            return {"findings": []}
        return {
            "summary": "No issues found.",
            "missing_protections": {"renter": [], "landlord": []},
            "questions": [],
            "parent_considerations": None,
        }

    try:
        # 1) Direct pipeline run: inspect TraceEntry + Decision objects.
        run_res = run_pipeline(
            lease_text.encode("utf-8"),
            Intake(state="CA"),
            pack,
            FakeLLM(handler=ok_llm),
        )
        traces_blob = "\n".join(t.model_dump_json() for t in run_res.traces)
        decisions_blob = "\n".join(d.model_dump_json() for d in run_res.decisions)

        # 2) HTTP 200 scan with marker filename + marker lease text.
        client_ok = TestClient(create_app(pack=pack, llm=FakeLLM(handler=ok_llm)))
        r_ok = client_ok.post(
            "/v1/scans",
            files={"file": (filename_marker, lease_text.encode("utf-8"), "text/plain")},
            data={"state": "CA"},
        )
        assert r_ok.status_code == 200

        # 3) HTTP 500 STEP_VALIDATION_ERROR with marker filename + marker lease text.
        client_err = TestClient(create_app(pack=pack, llm=FakeLLM(responses=["bad", "bad"])))
        r_err = client_err.post(
            "/v1/scans",
            files={"file": (filename_marker, lease_text.encode("utf-8"), "text/plain")},
            data={"state": "CA"},
        )
        assert r_err.status_code == 500

        # 4) HTTP 400 UNSUPPORTED_FILE_TYPE with marker filename + marker embedded in PNG bytes.
        bad_bytes = b"\x89PNG\r\n\x1a\n" + lease_marker.encode("utf-8") + personal_marker.encode()
        r_bad = client_ok.post(
            "/v1/scans",
            files={"file": (filename_marker, bad_bytes, "image/png")},
            data={"state": "CA"},
        )
        assert r_bad.status_code == 400
    finally:
        engine_logger.removeHandler(handler)
        engine_logger.setLevel(prev_level)

    assert captured_lines, "Expected structured logs to be captured during scans"
    logs_blob = "\n".join(captured_lines)
    errors_blob = r_err.text + "\n" + r_bad.text

    for marker in all_markers:
        assert marker not in logs_blob, f"Marker {marker} leaked into logs!"
        assert marker not in traces_blob, f"Marker {marker} leaked into traces!"
        assert marker not in decisions_blob, f"Marker {marker} leaked into decisions!"
        assert marker not in errors_blob, f"Marker {marker} leaked into error responses!"
