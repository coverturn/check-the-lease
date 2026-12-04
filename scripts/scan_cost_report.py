"""Run sample leases through the pipeline offline using recorded fixtures and report cost/speed.

Replays real recorded model responses from ``evals/fixtures/recorded_eval_responses.json``
(zero network calls), measures per-scan model calls, input/output tokens, estimated cost,
and per-stage timings, prints the Markdown report, and writes ``docs/scan-cost.md``.

Usage:
    python scripts/scan_cost_report.py
    python scripts/scan_cost_report.py --out docs/scan-cost.md
"""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from engine.llm.base import LLMClient, LLMResponse, Message  # noqa: E402
from engine.llm.groq import estimate_cost_usd  # noqa: E402
from engine.packs import load_pack  # noqa: E402
from engine.pipeline import Intake, run_pipeline  # noqa: E402
from engine.retrieval import InMemoryRuleRetriever  # noqa: E402
from evals.replay import ReplayLLM, load_replay_fixture  # noqa: E402
from evals.schema import LoadedEvalCase, load_eval_suite  # noqa: E402

DEFAULT_FIXTURE_PATH = REPO_ROOT / "evals" / "fixtures" / "recorded_eval_responses.json"
DEFAULT_PACK_PATH = REPO_ROOT / "packs" / "sample"
DEFAULT_OUT_PATH = REPO_ROOT / "docs" / "scan-cost.md"
PIPELINE_STAGES = (
    "ingest",
    "plan",
    "extract",
    "analyse",
    "self_check",
    "score",
    "escalate",
    "output",
)


class _TrackingReplayLLM(LLMClient):
    """Wrap ReplayLLM to capture the recorded real-model durations alongside pipeline traces."""

    def __init__(self, inner: ReplayLLM) -> None:
        self._inner = inner
        self.responses: list[LLMResponse] = []

    def complete(
        self,
        messages: list[Message],
        json_schema: dict[str, Any] | None = None,
    ) -> LLMResponse:
        resp = self._inner.complete(messages, json_schema=json_schema)
        self.responses.append(resp)
        return resp


class ScanCostRow(BaseModel):
    """Measured offline replay metrics for one sample lease scan."""

    case_id: str
    suite: str
    model: str
    model_calls: int
    input_tokens: int
    output_tokens: int
    total_tokens: int
    est_cost_usd: float
    recorded_model_ms: float
    stage_ms: dict[str, float] = Field(default_factory=dict)
    total_local_ms: float


def _discover_eval_cases() -> dict[str, tuple[str, LoadedEvalCase]]:
    """Index all synthetic eval cases by case_id across suites."""
    found: dict[str, tuple[str, LoadedEvalCase]] = {}
    for suite_name in ("leases", "injection", "leases-hard"):
        suite_dir = REPO_ROOT / "evals" / suite_name
        if not suite_dir.is_dir():
            continue
        for case in load_eval_suite(suite_dir):
            found.setdefault(case.case_id, (suite_name, case))
    return found


def run_cost_report(
    *,
    fixture_path: Path = DEFAULT_FIXTURE_PATH,
    pack_path: Path = DEFAULT_PACK_PATH,
) -> list[ScanCostRow]:
    """Run every fixture-backed sample lease through the full pipeline offline."""
    recorded = load_replay_fixture(fixture_path)
    cases_by_id = _discover_eval_cases()
    pack = load_pack(pack_path)
    prev_confirmed_only = os.environ.get("CONFIRMED_ONLY")
    if prev_confirmed_only is None:
        os.environ["CONFIRMED_ONLY"] = "false"
    try:
        retriever = InMemoryRuleRetriever(pack)

        rows: list[ScanCostRow] = []
        for case_id in sorted(recorded):
            if case_id not in cases_by_id:
                continue
            suite_name, case = cases_by_id[case_id]
            replay = _TrackingReplayLLM(ReplayLLM(recorded[case_id], case_id=case_id))
            intake = Intake(
                state=case.labels.jurisdiction,
                perspective=case.labels.perspective,
            )
            run_res = run_pipeline(
                case.document_path.read_bytes(),
                intake,
                pack,
                replay,
                retriever=retriever,
            )

            stage_ms: dict[str, float] = {stage: 0.0 for stage in PIPELINE_STAGES}
            for trace in run_res.traces:
                if trace.step in stage_ms:
                    stage_ms[trace.step] = round(stage_ms[trace.step] + trace.duration_ms, 2)

            model_calls = sum(t.model_calls for t in run_res.traces)
            input_tokens = sum(t.prompt_tokens for t in run_res.traces)
            output_tokens = sum(t.completion_tokens for t in run_res.traces)
            total_tokens = input_tokens + output_tokens
            model_name = next((r.model for r in replay.responses if r.model), "unknown")
            cost_vals = [t.cost_usd for t in run_res.traces if t.cost_usd is not None]
            if cost_vals:
                est_cost = round(sum(cost_vals), 6)
            else:
                est_cost = round(
                    estimate_cost_usd(model_name, input_tokens, output_tokens) or 0.0, 6
                )
            recorded_model_ms = round(sum(r.duration_ms for r in replay.responses), 1)
            total_local_ms = round(sum(stage_ms.values()), 2)

            rows.append(
                ScanCostRow(
                    case_id=case_id,
                    suite=suite_name,
                    model=model_name,
                    model_calls=model_calls,
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                    total_tokens=total_tokens,
                    est_cost_usd=est_cost,
                    recorded_model_ms=recorded_model_ms,
                    stage_ms=stage_ms,
                    total_local_ms=total_local_ms,
                )
            )
        return rows
    finally:
        if prev_confirmed_only is None:
            os.environ.pop("CONFIRMED_ONLY", None)


def render_cost_markdown(rows: Sequence[ScanCostRow], *, fixture_rel: str) -> str:
    """Format per-scan calls, tokens, cost, and per-stage timings as Markdown."""
    lines = [
        "# Scan Cost and Speed Report",
        "",
        "Generated offline by `python scripts/scan_cost_report.py` using recorded model "
        f"responses from `{fixture_rel}` (zero live API calls).",
        "",
        "## Per-Scan Model Calls, Tokens, and Cost",
        "",
        (
            "| Case | Suite | Model | Calls | Input Tokens | Output Tokens | "
            "Total Tokens | Est. Cost (USD) | Recorded Model Time (ms) |"
        ),
        "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    tot_calls = 0
    tot_in = 0
    tot_out = 0
    tot_cost = 0.0
    tot_model_ms = 0.0

    for row in rows:
        tot_calls += row.model_calls
        tot_in += row.input_tokens
        tot_out += row.output_tokens
        tot_cost += row.est_cost_usd
        tot_model_ms += row.recorded_model_ms
        lines.append(
            f"| `{row.case_id}` | {row.suite} | `{row.model}` | {row.model_calls} | "
            f"{row.input_tokens:,} | {row.output_tokens:,} | {row.total_tokens:,} | "
            f"${row.est_cost_usd:.6f} | {row.recorded_model_ms:,.1f} |"
        )
    lines.append(
        f"| **Total ({len(rows)} scans)** | | | **{tot_calls}** | "
        f"**{tot_in:,}** | **{tot_out:,}** | **{tot_in + tot_out:,}** | "
        f"**${tot_cost:.6f}** | **{tot_model_ms:,.1f}** |"
    )

    lines.extend(
        [
            "",
            "## Time per Pipeline Stage (Offline Replay, ms)",
            "",
            (
                "| Case | "
                + " | ".join(PIPELINE_STAGES)
                + " | Total Local (ms) |"
            ),
            "| --- | " + " | ".join("---:" for _ in PIPELINE_STAGES) + " | ---: |",
        ]
    )
    for row in rows:
        stage_cols = " | ".join(f"{row.stage_ms.get(s, 0.0):.2f}" for s in PIPELINE_STAGES)
        lines.append(f"| `{row.case_id}` | {stage_cols} | {row.total_local_ms:.2f} |")

    lines.append("")
    return "\n".join(lines)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run sample leases offline against recorded fixtures and report cost/speed."
    )
    parser.add_argument("--fixture", type=Path, default=DEFAULT_FIXTURE_PATH)
    parser.add_argument("--pack-path", type=Path, default=DEFAULT_PACK_PATH)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_PATH)
    parser.add_argument("--no-write", action="store_true", help="Print only; do not write file.")
    args = parser.parse_args(list(argv) if argv is not None else None)

    rows = run_cost_report(fixture_path=args.fixture, pack_path=args.pack_path)
    try:
        rel = str(args.fixture.resolve().relative_to(REPO_ROOT))
    except ValueError:
        rel = str(args.fixture)
    markdown = render_cost_markdown(rows, fixture_rel=rel)
    print(markdown, end="")
    if not args.no_write:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(markdown, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
