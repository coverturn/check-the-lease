"""Retrieval evaluation runner reporting Recall@3, Recall@5, and MRR."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path

import yaml
from pydantic import BaseModel, Field

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from engine.packs import Pack, load_pack  # noqa: E402
from engine.pipeline import Clause  # noqa: E402
from engine.retrieval import RuleRetriever, create_retriever  # noqa: E402

DEFAULT_CASES_PATH = REPO_ROOT / "evals" / "retrieval" / "california-starter.yaml"
DEFAULT_RESULTS_DIR = REPO_ROOT / "evals" / "results"


class RetrievalEvalCase(BaseModel):
    """One labelled retrieval test case."""

    id: str = Field(min_length=1)
    jurisdiction: str = Field(min_length=1)
    clause_text: str = Field(min_length=1)
    clause_type: str = "other"
    expected_rule_ids: list[str] = Field(min_length=1)


class RetrievalEvalSuite(BaseModel):
    """A named collection of retrieval evaluation cases."""

    name: str = Field(min_length=1)
    starter: bool = False
    description: str = ""
    cases: list[RetrievalEvalCase] = Field(min_length=1)


class CaseEvalResult(BaseModel):
    """Per-case retrieval metrics and returned rule IDs."""

    case_id: str
    jurisdiction: str
    expected_rule_ids: list[str]
    retrieved_rule_ids: list[str]
    recall_at_3: float
    recall_at_5: float
    reciprocal_rank: float


class RetrievalEvalReport(BaseModel):
    """Aggregate retrieval metrics written to evals/results/."""

    suite_name: str
    starter: bool
    retriever: str
    pack_id: str
    pack_version: str
    evaluated_at: datetime
    case_count: int
    recall_at_3: float
    recall_at_5: float
    mrr: float
    cases: list[CaseEvalResult]


def recall_at_k(expected: Sequence[str], retrieved: Sequence[str], k: int) -> float:
    """Compute recall@k for a single case."""
    expected_set = set(expected)
    if not expected_set:
        return 0.0
    hits = len(expected_set & set(retrieved[:k]))
    return hits / len(expected_set)


def reciprocal_rank(expected: Sequence[str], retrieved: Sequence[str]) -> float:
    """Compute reciprocal rank (1 / rank of first expected rule ID, or 0.0)."""
    expected_set = set(expected)
    for rank, rule_id in enumerate(retrieved, start=1):
        if rule_id in expected_set:
            return 1.0 / rank
    return 0.0


def load_suite(path: Path) -> RetrievalEvalSuite:
    """Load and validate a YAML retrieval evaluation suite."""
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    return RetrievalEvalSuite.model_validate(data)


def run_retrieval_eval(
    suite_path: Path = DEFAULT_CASES_PATH,
    *,
    pack: Pack | None = None,
    pack_path: Path | None = None,
    retriever: RuleRetriever | None = None,
    results_dir: Path | None = DEFAULT_RESULTS_DIR,
) -> RetrievalEvalReport:
    """Run all cases in ``suite_path``, compute metrics, and optionally write JSON output."""
    suite = load_suite(suite_path)
    default_pack = pack_path or REPO_ROOT / "packs" / "sample"
    active_pack = pack if pack is not None else load_pack(default_pack)
    active_retriever = retriever if retriever is not None else create_retriever(active_pack)

    case_results: list[CaseEvalResult] = []
    for case in suite.cases:
        clause = Clause(
            clause_type=case.clause_type,
            label=case.clause_type.replace("_", " ").title(),
            value=case.clause_text[:120],
            original_quote=case.clause_text,
        )
        retrieved = active_retriever.retrieve(clause, case.jurisdiction)
        retrieved_ids = [item.rule.id for item in retrieved]
        case_results.append(
            CaseEvalResult(
                case_id=case.id,
                jurisdiction=case.jurisdiction,
                expected_rule_ids=list(case.expected_rule_ids),
                retrieved_rule_ids=retrieved_ids[:5],
                recall_at_3=round(recall_at_k(case.expected_rule_ids, retrieved_ids, 3), 4),
                recall_at_5=round(recall_at_k(case.expected_rule_ids, retrieved_ids, 5), 4),
                reciprocal_rank=round(reciprocal_rank(case.expected_rule_ids, retrieved_ids), 4),
            )
        )

    count = len(case_results)
    avg_r3 = round(sum(c.recall_at_3 for c in case_results) / count, 4)
    avg_r5 = round(sum(c.recall_at_5 for c in case_results) / count, 4)
    avg_mrr = round(sum(c.reciprocal_rank for c in case_results) / count, 4)

    report = RetrievalEvalReport(
        suite_name=suite.name,
        starter=suite.starter,
        retriever=type(active_retriever).__name__,
        pack_id=active_pack.config.id,
        pack_version=active_pack.version_tag(),
        evaluated_at=datetime.now(UTC),
        case_count=count,
        recall_at_3=avg_r3,
        recall_at_5=avg_r5,
        mrr=avg_mrr,
        cases=case_results,
    )

    if results_dir is not None:
        results_dir.mkdir(parents=True, exist_ok=True)
        out_path = results_dir / f"retrieval-{suite.name}.json"
        out_path.write_text(
            json.dumps(report.model_dump(mode="json"), indent=2) + "\n",
            encoding="utf-8",
        )

    return report


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for evals/retrieval/runner.py."""
    parser = argparse.ArgumentParser(description="Run retrieval evaluation metrics.")
    parser.add_argument(
        "--cases",
        type=Path,
        default=DEFAULT_CASES_PATH,
        help="Path to the YAML evaluation suite.",
    )
    parser.add_argument(
        "--pack-path",
        type=Path,
        default=None,
        help="Path to the rule pack (defaults to PACK_PATH or packs/sample).",
    )
    parser.add_argument(
        "--results-dir",
        type=Path,
        default=DEFAULT_RESULTS_DIR,
        help="Directory to write JSON results.",
    )
    args = parser.parse_args(list(argv) if argv is not None else None)

    report = run_retrieval_eval(
        args.cases,
        pack_path=args.pack_path,
        results_dir=args.results_dir,
    )
    starter_note = " (STARTER CASES)" if report.starter else ""
    print(f"Suite: {report.suite_name}{starter_note} | Retriever: {report.retriever}")
    print(
        f"Cases: {report.case_count} | Recall@3: {report.recall_at_3:.4f} | "
        f"Recall@5: {report.recall_at_5:.4f} | MRR: {report.mrr:.4f}"
    )
    for item in report.cases:
        print(
            f"  {item.case_id}: R@3={item.recall_at_3:.2f} R@5={item.recall_at_5:.2f} "
            f"RR={item.reciprocal_rank:.2f} top={item.retrieved_rule_ids[:3]}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
