"""Step 4 (Analyse): retrieve rules per clause and compare with bounded concurrency."""

from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor

from opentelemetry import context as otel_context
from pydantic import BaseModel, Field

from engine.llm.base import LLMClient, LLMResponse, Message
from engine.packs.schema import Pack
from engine.pipeline.llm_helpers import (
    call_structured_llm,
    fence_document,
    new_document_fence,
    with_data_fence_instruction,
)
from engine.pipeline.models import (
    Clause,
    Decision,
    DecisionReason,
    Finding,
    Intake,
    Plan,
    RetrievedRule,
)
from engine.retrieval.base import RuleRetriever
from engine.retrieval.factory import is_confirmed_only
from engine.tracing.otel import run_in_otel_context

DEFAULT_MAX_CONCURRENCY = 4

_COMPLIANT_TITLE_RE = re.compile(
    r"\b(?:complies?\s+with|aligns?\s+with|consistent\s+with|meets?\s+(?:california|state)|"
    r"follows?\s+(?:california|state))\b",
    re.IGNORECASE,
)
_NEGATION_RE = re.compile(
    r"\b(?:not|non|fail|fails|conflict|conflicts|exceed|exceeds|violat|contrary|below|short)\b",
    re.IGNORECASE,
)
_OMISSION_TITLE_RE = re.compile(
    r"\b(?:missing\b|not\s+addressed|not\s+specified|not\s+mentioned|not\s+included|"
    r"may\s+omit|omits?\s+|does\s+not\s+(?:mention|specify|state|address|include)|"
    r"fails?\s+to\s+(?:mention|specify|state|address|include)|may\s+be\s+incomplete|"
    r"incomplete\s+statutory|vagueness\s+of|may\s+be\s+vague)\b",
    re.IGNORECASE,
)


def _is_compliant_or_omission_finding(title: str) -> bool:
    """Return True when a finding title describes compliance or mere silence/omission.

    Compliant clauses are not potential issues, and unmentioned statutory protections
    belong in ``missing_protections`` rather than ``potential_issues``.
    """
    if _COMPLIANT_TITLE_RE.search(title) and not _NEGATION_RE.search(title):
        return True
    if _OMISSION_TITLE_RE.search(title):
        return True
    return False


class _ClauseFindingItem(BaseModel):
    """One finding returned for a single clause comparison."""

    rule_id: str | None = None
    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    citation: str | None = None
    severity_signal: float = Field(default=0.5, ge=0.0, le=1.0)
    conflicts_with_rule: bool = True
    is_omission_only: bool = False


class _AnalyseClauseOutput(BaseModel):
    """Structured schema expected from the Analyse model call."""

    findings: list[_ClauseFindingItem] = Field(default_factory=list)


def _format_retrieved_rules(retrieved: list[RetrievedRule]) -> str:
    """Format retrieved rules and their matching statute passages for the prompt."""
    if not retrieved:
        return "No jurisdiction rules were retrieved for this clause. Do not invent any citations."
    lines: list[str] = []
    for item in retrieved:
        rule = item.rule
        citation_part = f" | Citation: {rule.citation}" if rule.citation else " | Citation: none"
        lines.append(f"- [{rule.id}] (score {item.score:.2f}) {rule.text}{citation_part}")
        for passage in item.statute_passages:
            sub = f" {passage.subsection}" if passage.subsection else ""
            lines.append(
                f"    Statute passage ({passage.citation}{sub}, score {passage.score:.2f}): "
                f"{passage.content}"
            )
    return "\n".join(lines)


def _analyse_one_clause(
    clause: Clause,
    *,
    system_prompt: str,
    jurisdiction_display: str,
    all_terms_summary: str,
    plan: Plan,
    intake: Intake,
    retriever: RuleRetriever,
    llm: LLMClient,
    decisions: list[Decision] | None = None,
) -> tuple[list[Finding], list[LLMResponse]]:
    """Retrieve rules for one clause and run its comparison model call."""

    def note(reason: DecisionReason, rule_id: str | None, kept: bool) -> None:
        if decisions is not None:
            decisions.append(
                Decision(
                    stage="analyse",
                    reason=reason,
                    clause_type=clause.clause_type,
                    rule_id=rule_id,
                    kept=kept,
                )
            )

    retrieved = retriever.retrieve(clause, plan.jurisdiction)
    confirmed_only = is_confirmed_only()
    if confirmed_only:
        retrieved = [item for item in retrieved if item.rule.is_confirmed]
    allowed_rule_ids = {item.rule.id for item in retrieved}

    fence = new_document_fence()
    fenced_system = with_data_fence_instruction(system_prompt, fence=fence)
    clause_fields = (
        f"Clause label: {clause.label}\n"
        f"Extracted value: {clause.value}\n"
        f"Clause quote:\n{clause.original_quote}"
    )

    user_content = (
        f"Jurisdiction:\n{fence_document(jurisdiction_display, fence=fence)}\n"
        f"Perspective: {intake.perspective}\n"
        f"Stage: {intake.stage}\n"
        f"Clause type: {clause.clause_type}\n\n"
        f"OTHER EXTRACTED TERMS IN THIS DOCUMENT (for cross-clause context such as "
        f"comparing a deposit amount against monthly rent):\n"
        f"{fence_document(all_terms_summary, fence=fence)}\n\n"
        f"RETRIEVED RULES (cite ONLY from this list):\n"
        f"{_format_retrieved_rules(retrieved)}\n\n"
        f"Clause details and quote:\n{fence_document(clause_fields, fence=fence)}"
    )

    messages = [
        Message(role="system", content=fenced_system),
        Message(role="user", content=user_content),
    ]
    parsed, responses = call_structured_llm(
        llm, messages, _AnalyseClauseOutput, step_name="analyse"
    )

    citation_by_rule_id = {
        hit.rule.id: hit.rule.citation for hit in retrieved if hit.rule.citation
    }
    clause_findings: list[Finding] = []
    if not parsed.findings:
        note("no_conflict_found", None, False)
    for item in parsed.findings:
        rule_id = item.rule_id.strip() if item.rule_id and item.rule_id.strip() else None
        if rule_id is not None and rule_id not in allowed_rule_ids:
            if confirmed_only:
                note("unconfirmed_rule_blocked", rule_id, False)
                continue
            rule_id = None
        if confirmed_only and rule_id is None:
            note("unconfirmed_rule_blocked", None, False)
            continue

        # The citation always comes from the chosen rule, never from model text, so a
        # finding cannot pair one rule with another rule's statute (audit finding 14).
        citation = citation_by_rule_id.get(rule_id) if rule_id is not None else None

        title = item.title.strip()
        explanation = item.explanation.strip()
        if not title or not explanation:
            # Blank text is unusable. Skip it instead of crashing the scan (finding 15).
            note("blank_model_text", rule_id, False)
            continue
        if not item.conflicts_with_rule or item.is_omission_only:
            # Compliant clauses and silence/omissions belong in missing_protections, not flags.
            note("model_said_compliant_or_omission", rule_id, False)
            continue
        if _is_compliant_or_omission_finding(title):
            note("title_reads_as_compliant_or_omission", rule_id, False)
            continue

        note("finding_proposed", rule_id, True)

        clause_findings.append(
            Finding(
                clause=clause,
                retrieved_rules=retrieved,
                rule_id=rule_id,
                title=title,
                explanation=explanation,
                citation=citation,
                original_quote=clause.original_quote,
                severity_signal=item.severity_signal,
            )
        )

    return clause_findings, responses


def analyse_clauses(
    clauses: list[Clause],
    plan: Plan,
    intake: Intake,
    pack: Pack,
    retriever: RuleRetriever,
    llm: LLMClient,
    *,
    document_header: str | None = None,
    max_concurrency: int = DEFAULT_MAX_CONCURRENCY,
    decisions: list[Decision] | None = None,
) -> tuple[list[Finding], list[LLMResponse]]:
    """Compare each clause against retrieved rules, preserving exact input clause order."""
    if not clauses:
        return [], []

    system_prompt = pack.prompt_for("analyse")
    jurisdiction_display = (
        pack.jurisdiction_name(plan.jurisdiction)
        if plan.jurisdiction
        else (intake.state or "unknown")
    )
    terms_lines = [f"- {c.label} ({c.clause_type}): {c.value}" for c in clauses]
    if document_header and document_header.strip():
        all_terms_summary = (
            f"Document header (property / landlord details):\n{document_header.strip()}\n\n"
            f"Extracted terms:\n" + "\n".join(terms_lines)
        )
    else:
        all_terms_summary = "\n".join(terms_lines)

    def run_for(clause: Clause) -> tuple[list[Finding], list[LLMResponse]]:
        return _analyse_one_clause(
            clause,
            system_prompt=system_prompt,
            jurisdiction_display=jurisdiction_display,
            all_terms_summary=all_terms_summary,
            plan=plan,
            intake=intake,
            retriever=retriever,
            llm=llm,
            decisions=decisions,
        )

    if max_concurrency <= 1 or len(clauses) <= 1:
        ordered_outputs = [run_for(clause) for clause in clauses]
    else:
        workers = min(max_concurrency, len(clauses))
        parent_ctx = otel_context.get_current()
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = [
                pool.submit(run_in_otel_context, parent_ctx, run_for, clause)
                for clause in clauses
            ]
            ordered_outputs = [future.result() for future in futures]

    findings: list[Finding] = []
    all_responses: list[LLMResponse] = []
    for clause_findings, responses in ordered_outputs:
        findings.extend(clause_findings)
        all_responses.extend(responses)

    return findings, all_responses
