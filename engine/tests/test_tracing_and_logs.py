"""Offline tests for OpenTelemetry tracing, structured JSON logs, and privacy guarantees."""

from __future__ import annotations

import io
import json
import logging
from pathlib import Path

from fastapi.testclient import TestClient
from opentelemetry.sdk.trace import ReadableSpan
from opentelemetry.sdk.trace.export import ConsoleSpanExporter
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from engine.app import create_app
from engine.llm import FakeLLM
from engine.packs import load_pack
from engine.tracing import JsonLogFormatter, configure_tracing, reset_tracing

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")

DOC_MARKER = "UNIQUE_LEASE_PRIVACY_MARKER_987654321"
QUESTION_MARKER = "UNIQUE_QUESTION_PRIVACY_MARKER_123456789"
KEY_MARKER = "UNIQUE_ENGINE_KEY_SECRET_555666777"

QUOTE_DEPOSIT = (
    f"Tenant shall pay a security deposit of $9,600.00 ({DOC_MARKER}) upon signing this lease."
)
QUOTE_ENTRY = (
    f"Landlord may enter the premises at any time without notice ({DOC_MARKER})."
)
SYNTHETIC_LEASE = (
    "RESIDENTIAL LEASE AGREEMENT - CALIFORNIA\n"
    "Monthly rent is $3,200.00 due on the 1st of each month.\n"
    f"{QUOTE_DEPOSIT}\n"
    f"{QUOTE_ENTRY}\n"
).encode()


def _multi_clause_fake_llm() -> FakeLLM:
    def handler(messages: list[object], schema: dict[str, object] | None) -> dict[str, object]:
        props = set((schema or {}).get("properties", {}))  # type: ignore[arg-type]
        if "is_target_contract" in props:
            return {
                "is_target_contract": True,
                "detected_contract_type": "residential lease",
                "detected_jurisdiction": "CA",
                "clause_types": ["deposit", "entry"],
                "suspected_prompt_injection": False,
            }
        if "clauses" in props:
            return {
                "clauses": [
                    {
                        "clause_type": "deposit",
                        "label": "Security Deposit",
                        "value": "$9,600",
                        "original_quote": QUOTE_DEPOSIT,
                    },
                    {
                        "clause_type": "entry",
                        "label": "Landlord Entry",
                        "value": "Any time without notice",
                        "original_quote": QUOTE_ENTRY,
                    },
                ]
            }
        if "findings" in props:
            return {
                "findings": [
                    {
                        "rule_id": "us-lease.CA.006",
                        "title": "Security deposit exceeds limit",
                        "explanation": f"Excessive deposit ({DOC_MARKER}).",
                        "citation": "Cal. Civ. Code § 1950.5",
                        "severity_signal": 0.9,
                    }
                ]
            }
        if "supported" in props:
            return {"supported": True, "reason": "Verified."}
        if "answer" in props:
            return {
                "answer": "California generally limits residential security deposits.",
                "citations": [],
                "answered": True,
            }
        return {
            "summary": "Two issues flagged.",
            "missing_protections": {"renter": [], "landlord": []},
            "questions": ["Can the deposit be reduced?"],
            "parent_considerations": None,
        }

    return FakeLLM(handler=handler)


def _span_dump(spans: list[ReadableSpan]) -> str:
    """Serialize all span names, attributes, statuses, and events for privacy inspection."""
    records: list[dict[str, object]] = []
    for span in spans:
        events = [
            {"name": ev.name, "attributes": dict(ev.attributes or {})}
            for ev in span.events
        ]
        records.append(
            {
                "name": span.name,
                "attributes": dict(span.attributes or {}),
                "status": span.status.description,
                "events": events,
            }
        )
    return json.dumps(records, default=str)


def test_scan_creates_single_trace_with_step_and_llm_spans_and_zero_leaks() -> None:
    exporter = InMemorySpanExporter()
    configure_tracing(exporter=exporter, simple_processor=True)

    log_buffer = io.StringIO()
    handler = logging.StreamHandler(log_buffer)
    handler.setFormatter(JsonLogFormatter())
    engine_logger = logging.getLogger("engine")
    engine_logger.addHandler(handler)
    old_level = engine_logger.level
    engine_logger.setLevel(logging.INFO)

    try:
        app = create_app(
            pack=SAMPLE_PACK,
            llm=_multi_clause_fake_llm(),
            engine_key=KEY_MARKER,
        )
        client = TestClient(app)
        res = client.post(
            "/v1/scans",
            headers={"X-Engine-Key": KEY_MARKER},
            files={"file": ("lease.txt", SYNTHETIC_LEASE, "text/plain")},
            data={"state": "CA"},
        )
        assert res.status_code == 200

        spans = list(exporter.get_finished_spans())
        assert spans, "Expected OpenTelemetry spans to be recorded"

        # Single trace across the entire scan, including concurrent ThreadPoolExecutor workers.
        trace_ids = {s.context.trace_id for s in spans if s.context is not None}
        assert len(trace_ids) == 1

        span_names = [s.name for s in spans]
        assert "pipeline.scan" in span_names
        for step in (
            "ingest",
            "plan",
            "extract",
            "analyse",
            "score",
            "self_check",
            "escalate",
            "output",
        ):
            assert f"pipeline.step.{step}" in span_names

        llm_spans = [s for s in spans if s.name == "llm.call"]
        # plan (1) + extract (1) + analyse (2) + self_check (2) + output (1) = 7 calls
        assert len(llm_spans) >= 5
        for span in llm_spans:
            attrs = dict(span.attributes or {})
            for required_attr in (
                "model",
                "prompt_tokens",
                "completion_tokens",
                "total_tokens",
                "cost_usd",
                "duration_ms",
                "outcome",
            ):
                assert required_attr in attrs, f"Missing {required_attr} on llm.call span"

        root_spans = [s for s in spans if s.name == "pipeline.scan"]
        assert len(root_spans) == 1
        root_attrs = dict(root_spans[0].attributes or {})
        assert root_attrs["outcome"] == "ok"
        assert root_attrs["model_calls"] == len(llm_spans)
        assert root_attrs["duration_ms"] >= 0.0

        # Structured JSON log lines must parse cleanly.
        log_lines = [line for line in log_buffer.getvalue().splitlines() if line.strip()]
        assert log_lines, "Expected at least one structured JSON log line"
        parsed_logs = [json.loads(line) for line in log_lines]
        assert any(entry.get("event") == "scan_completed" for entry in parsed_logs)
        for entry in parsed_logs:
            assert "severity" in entry
            assert "timestamp" in entry
            assert "message" in entry

        # Privacy check: neither document text marker nor shared key in any span or log.
        serialized_spans = _span_dump(spans)
        raw_logs = log_buffer.getvalue()
        assert DOC_MARKER not in serialized_spans
        assert KEY_MARKER not in serialized_spans
        assert DOC_MARKER not in raw_logs
        assert KEY_MARKER not in raw_logs
    finally:
        engine_logger.removeHandler(handler)
        engine_logger.setLevel(old_level)
        reset_tracing()


def test_ask_trace_and_logs_contain_no_question_or_key_text() -> None:
    exporter = InMemorySpanExporter()
    configure_tracing(exporter=exporter, simple_processor=True)

    log_buffer = io.StringIO()
    handler = logging.StreamHandler(log_buffer)
    handler.setFormatter(JsonLogFormatter())
    engine_logger = logging.getLogger("engine")
    engine_logger.addHandler(handler)
    old_level = engine_logger.level
    engine_logger.setLevel(logging.INFO)

    try:
        app = create_app(
            pack=SAMPLE_PACK,
            llm=_multi_clause_fake_llm(),
            engine_key=KEY_MARKER,
        )
        client = TestClient(app)
        res = client.post(
            "/v1/ask",
            headers={"X-Engine-Key": KEY_MARKER},
            json={
                "question": f"What is the security deposit cap in CA? ({QUESTION_MARKER})",
                "state": "CA",
            },
        )
        assert res.status_code == 200

        spans = list(exporter.get_finished_spans())
        assert any(s.name == "pipeline.ask" for s in spans)
        assert any(s.name == "llm.call" for s in spans)
        trace_ids = {s.context.trace_id for s in spans if s.context is not None}
        assert len(trace_ids) == 1

        serialized_spans = _span_dump(spans)
        raw_logs = log_buffer.getvalue()
        assert QUESTION_MARKER not in serialized_spans
        assert KEY_MARKER not in serialized_spans
        assert QUESTION_MARKER not in raw_logs
        assert KEY_MARKER not in raw_logs
    finally:
        engine_logger.removeHandler(handler)
        engine_logger.setLevel(old_level)
        reset_tracing()


def test_default_local_exporter_is_console_and_respects_none(monkeypatch) -> None:
    from opentelemetry.sdk.trace.sampling import ALWAYS_ON

    from engine.tracing.otel import _build_default_exporter

    monkeypatch.delenv("K_SERVICE", raising=False)
    monkeypatch.delenv("OTEL_TRACES_EXPORTER", raising=False)
    assert isinstance(_build_default_exporter(), ConsoleSpanExporter)

    provider = configure_tracing(exporter=InMemorySpanExporter(), simple_processor=True)
    try:
        assert provider.sampler is ALWAYS_ON
    finally:
        reset_tracing()

    monkeypatch.setenv("OTEL_TRACES_EXPORTER", "none")
    assert _build_default_exporter() is None
