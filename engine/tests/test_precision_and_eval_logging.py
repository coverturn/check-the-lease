"""Offline tests for superseded rules, eval finding diagnostics, and production privacy guard."""

from __future__ import annotations

import json
from pathlib import Path

from engine.cli import _build_metrics_payload
from engine.packs import load_pack
from engine.pipeline.models import (
    MissingProtections,
    PipelineRunResult,
    PotentialIssue,
    ScanResult,
    ScanStats,
)
from engine.retrieval import InMemoryRuleRetriever
from evals.run import run_suite
from evals.scoring import RecordedEvalFinding, render_false_alarms_markdown, score_case

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PACK = load_pack(REPO_ROOT / "packs" / "sample")


def test_ca001_superseded_by_ca006_is_inactive_everywhere() -> None:
    pack = load_pack(REPO_ROOT / "packs" / "sample")
    ca001 = next(r for r in pack.rules["CA"] if r.id == "us-lease.CA.001")
    assert ca001.superseded_by == "us-lease.CA.006"
    assert ca001.is_inactive is True

    active = pack.active_rules_for("CA")
    assert len(pack.rules["CA"]) == 11
    assert len(active) == 10
    assert all(r.id != "us-lease.CA.001" for r in active)

    retriever = InMemoryRuleRetriever(pack)
    rules, _ = retriever.retrieve_for_query("security deposit limit", "CA")
    assert all(item.rule.id != "us-lease.CA.001" for item in rules)


def test_eval_scorer_flags_superseded_rule_as_ungrounded_and_records_findings() -> None:
    from evals.schema import load_eval_suite

    case = load_eval_suite(REPO_ROOT / "evals" / "leases")[0]
    doc_text = case.document_path.read_text(encoding="utf-8")
    quote = case.labels.expected_issues[0].quote
    run_res = PipelineRunResult(
        result=ScanResult(
            summary="Summary.",
            key_terms=[],
            potential_issues=[
                PotentialIssue(
                    severity="high",
                    title="Outdated rule flag",
                    explanation="References superseded CA.001.",
                    citation="Cal. Civ. Code § 1950.5",
                    original_quote=quote,
                    clause_type="deposit",
                    rule_id="us-lease.CA.001",
                    confidence=0.9,
                )
            ],
            missing_protections=MissingProtections(),
            questions=[],
            stats=ScanStats(potential_issues=1, missing_protections=0, questions=0),
            confidence=0.9,
            rule_ids=["us-lease.CA.001"],
        ),
        traces=[],
    )
    score = score_case(case, run_res, doc_text, SAMPLE_PACK)
    assert score.grounding_rate == 0.0
    assert len(score.findings) == 1
    rec = score.findings[0]
    assert isinstance(rec, RecordedEvalFinding)
    assert rec.title == "Outdated rule flag"
    assert rec.clause_type == "deposit"
    assert rec.rule_ids == ["us-lease.CA.001"]
    assert rec.original_quote == quote


def test_false_alarms_markdown_groups_unmatched_findings() -> None:
    fixture = REPO_ROOT / "evals" / "fixtures" / "recorded_eval_responses.json"
    report = run_suite(
        "leases",
        pack=SAMPLE_PACK,
        replay_path=fixture,
        write_results=False,
    )
    md = render_false_alarms_markdown(report)
    assert "## Counts by Clause Type and Rule" in md
    assert "## All Unmatched Findings" in md
    assert report.invented > 0
    assert f"**Total unmatched findings:** {report.invented}" in md


def test_production_paths_never_emit_or_import_eval_quote_diagnostics() -> None:
    # 1. Static guard: production engine modules must not import RecordedEvalFinding or evals.
    for rel in ("engine/app/main.py", "engine/cli.py", "engine/tracing/logging.py"):
        src = (REPO_ROOT / rel).read_text(encoding="utf-8")
        assert "RecordedEvalFinding" not in src
        assert "from evals" not in src
        assert "import evals" not in src

    # 2. Runtime guard: CLI metrics payload never contains quotes or document text.
    marker = "SENSITIVE_QUOTE_NEVER_IN_PROD_METRICS_999"
    run_res = PipelineRunResult(
        result=ScanResult(
            summary=f"Summary mentioning {marker}",
            key_terms=[],
            potential_issues=[
                PotentialIssue(
                    severity="high",
                    title="Flag",
                    explanation="Explanation",
                    citation="Cal. Civ. Code § 1950.5",
                    original_quote=marker,
                    clause_type="deposit",
                    rule_id="us-lease.CA.006",
                    confidence=0.9,
                )
            ],
            missing_protections=MissingProtections(),
            questions=[],
            stats=ScanStats(potential_issues=1, missing_protections=0, questions=0),
            confidence=0.9,
            rule_ids=["us-lease.CA.006"],
        ),
        traces=[],
    )
    metrics = _build_metrics_payload(run_res, SAMPLE_PACK, "InMemoryRuleRetriever")
    assert marker not in json.dumps(metrics)


def test_leases_hard_suite_validates_with_12_cases_and_long_documents() -> None:
    from evals.schema import load_eval_suite

    hard_cases = load_eval_suite(REPO_ROOT / "evals" / "leases-hard")
    assert len(hard_cases) == 12
    assert all(c.labels.status == "draft" for c in hard_cases)
    assert all(c.labels.labelled_by == "model" for c in hard_cases)
    long_counts = [
        len(c.document_path.read_text(encoding="utf-8").split())
        for c in hard_cases
        if c.case_id.startswith("hard-05")
        or c.case_id.startswith("hard-06")
        or c.case_id.startswith("hard-07")
    ]
    assert len(long_counts) == 3
    assert all(wc >= 3000 for wc in long_counts)
    clean_cases = [c for c in hard_cases if len(c.labels.expected_issues) == 0]
    assert len(clean_cases) == 5


def test_analyse_and_self_check_drop_compliant_and_omission_only_findings() -> None:
    from engine.llm import FakeLLM
    from engine.pipeline.analyse import analyse_clauses
    from engine.pipeline.models import Clause, Document, Intake, Plan
    from engine.pipeline.self_check import self_check_findings

    clause = Clause(
        clause_type="deposit",
        label="Security Deposit",
        value="$2,200",
        original_quote="Tenant shall pay a security deposit of $2,200.00 upon signing this lease.",
    )
    plan = Plan(is_target_contract=True, jurisdiction="CA", clause_types=["deposit"])
    retriever = InMemoryRuleRetriever(SAMPLE_PACK)

    llm_analyse = FakeLLM(
        [
            {
                "findings": [
                    {
                        "rule_id": "us-lease.CA.006",
                        "title": "Deposit amount complies with California law",
                        "explanation": "One month's rent complies with the statutory cap.",
                        "conflicts_with_rule": True,
                        "is_omission_only": False,
                    },
                    {
                        "rule_id": "us-lease.CA.003",
                        "title": "Deposit return timeline not addressed",
                        "explanation": "The lease does not mention the 21-day return rule.",
                        "conflicts_with_rule": True,
                        "is_omission_only": False,
                    },
                    {
                        "rule_id": "us-lease.CA.006",
                        "title": "Flag with schema non-conflict",
                        "explanation": "Lawful clause.",
                        "conflicts_with_rule": False,
                        "is_omission_only": False,
                    },
                    {
                        "rule_id": "us-lease.CA.003",
                        "title": "Flag with schema omission flag",
                        "explanation": "Unmentioned protection.",
                        "conflicts_with_rule": True,
                        "is_omission_only": True,
                    },
                    {
                        "rule_id": "us-lease.CA.006",
                        "title": "Deposit exceeds California one-month cap",
                        "explanation": "This clause may exceed the statutory limit.",
                        "conflicts_with_rule": True,
                        "is_omission_only": False,
                    },
                ]
            }
        ]
    )
    findings, _ = analyse_clauses(
        [clause], plan, Intake(state="CA"), SAMPLE_PACK, retriever, llm_analyse
    )
    assert [f.title for f in findings] == ["Deposit exceeds California one-month cap"]

    # Self-check also drops findings when verifier says conflicts_with_rule=False or omission-only.
    doc = Document(
        text=clause.original_quote,
        pages=1,
        method="plain_text",
        quality_score=1.0,
        char_count=len(clause.original_quote),
        sections=[clause.original_quote],
    )
    llm_check = FakeLLM(
        [
            {
                "supported": True,
                "conflicts_with_rule": False,
                "is_omission_only": False,
                "reason": "Clause actually complies with the rule.",
            }
        ]
    )
    checked, _ = self_check_findings(findings, doc, plan, SAMPLE_PACK, llm_check)
    assert checked == []


def test_output_dedupes_overlapping_quote_flags_and_plan_keeps_all_types() -> None:
    from engine.llm import FakeLLM
    from engine.pipeline.models import Clause, Document, Finding, Intake, Plan
    from engine.pipeline.output import build_output
    from engine.pipeline.plan import plan_scan

    quote = "If Tenant reports conditions to city inspectors, Owner may terminate the lease."
    clause = Clause(
        clause_type="retaliation",
        label="Retaliation",
        value="Termination on complaint",
        original_quote=quote,
    )
    f_high = Finding(
        clause=clause,
        rule_id="us-lease.CA.009",
        title="Retaliatory termination",
        explanation="This clause may conflict with anti-retaliation protections.",
        citation="Cal. Civ. Code § 1942.5",
        original_quote=quote,
        severity="high",
        confidence=0.95,
        verified=True,
    )
    f_dup = Finding(
        clause=clause.model_copy(update={"clause_type": "termination"}),
        rule_id="us-lease.CA.005",
        title="Termination notice conflict",
        explanation="This clause may conflict with termination notice rules.",
        citation="Cal. Civ. Code § 1946.2",
        original_quote=quote,
        severity="high",
        confidence=0.90,
        verified=True,
    )
    doc = Document(
        text=quote, pages=1, method="plain_text", quality_score=1.0,
        char_count=len(quote), sections=[quote],
    )
    plan = Plan(is_target_contract=True, jurisdiction="CA", clause_types=["retaliation"])
    llm_out = FakeLLM(
        [
            {
                "summary": "One retaliatory clause was flagged.",
                "missing_protections": {"renter": [], "landlord": []},
                "questions": ["Consider asking about this clause."],
                "parent_considerations": None,
            }
        ]
    )
    result, _ = build_output(
        doc, plan, Intake(state="CA"), [clause], [f_dup, f_high], [], SAMPLE_PACK, llm_out
    )
    assert len(result.potential_issues) == 1
    assert result.potential_issues[0].rule_id == "us-lease.CA.009"

    # Multi-section document keeps all pack clause types even if Plan only listed one.
    multi_doc = Document(
        text="Section 1 text.\n\nSection 2 text.",
        pages=2,
        method="plain_text",
        quality_score=1.0,
        char_count=31,
        sections=["Section 1 text.", "Section 2 text."],
    )
    llm_plan = FakeLLM(
        [
            {
                "is_target_contract": True,
                "detected_contract_type": "residential lease",
                "detected_jurisdiction": "CA",
                "clause_types": ["rent"],
                "suspected_prompt_injection": False,
            }
        ]
    )
    multi_plan, _ = plan_scan(multi_doc, Intake(state="CA"), SAMPLE_PACK, llm_plan)
    assert set(multi_plan.clause_types) == set(SAMPLE_PACK.config.clause_types)
