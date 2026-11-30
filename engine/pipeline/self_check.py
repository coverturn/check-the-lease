"""Step 6 (Self-check): code citation/quote checks followed by per-finding LLM verification."""

from __future__ import annotations

from pydantic import BaseModel

from engine.llm.base import LLMClient, LLMResponse, Message
from engine.packs.schema import Pack
from engine.pipeline.citations import (
    is_known_citation,
    known_citations,
    known_citations_from_rules,
    quote_appears_in_lease,
)
from engine.pipeline.llm_helpers import (
    call_structured_llm,
    fence_document,
    with_data_fence_instruction,
)
from engine.pipeline.models import Clause, Document, Finding, Plan


class _SelfCheckLLMOutput(BaseModel):
    """Structured schema expected from the per-finding Self-check model call."""

    supported: bool
    reason: str = ""


def _matched_rule_summary(finding: Finding) -> str:
    """Describe the matched rule (or retrieved rules) for the verification prompt."""
    if finding.rule_id:
        for item in finding.retrieved_rules:
            if item.rule.id == finding.rule_id:
                cite = f" ({item.rule.citation})" if item.rule.citation else ""
                return f"[{item.rule.id}] {item.rule.text}{cite}"
    if finding.citation:
        return f"Cited rule: {finding.citation}"
    if finding.retrieved_rules:
        first = finding.retrieved_rules[0].rule
        cite = f" ({first.citation})" if first.citation else ""
        return f"[{first.id}] {first.text}{cite}"
    return "No specific statutory rule cited."


def self_check_findings(
    findings: list[Finding],
    document: Document,
    plan: Plan,
    pack: Pack,
    llm: LLMClient,
    clauses: list[Clause] | None = None,
) -> tuple[list[Finding], list[LLMResponse]]:
    """Verify citations and quotes in code, then run one model check per surviving finding.

    Drops any finding whose quote cannot be verified in the document or that
    fails the second model pass.
    """
    system_prompt = with_data_fence_instruction(pack.prompt_for("self_check"))
    jurisdiction_known = known_citations(plan.jurisdiction, pack)
    verified_findings: list[Finding] = []
    all_responses: list[LLMResponse] = []

    terms_block = ""
    if clauses:
        terms_lines = "\n".join(f"- {c.label} ({c.clause_type}): {c.value}" for c in clauses)
        terms_block = (
            f"\nOther extracted document terms (for cross-clause arithmetic such as deposit vs "
            f"monthly rent):\n{fence_document(terms_lines)}\n"
        )

    for finding in findings:
        # 1. Code check: verbatim quote must appear in the document.
        quote = (finding.original_quote or "").strip()
        if not quote or not quote_appears_in_lease(quote, document.text):
            continue

        # 2. Code check: citation must be known for the jurisdiction and retrieved rules.
        citation = finding.citation
        rule_id = finding.rule_id
        if citation is not None:
            stripped = citation.strip()
            if not stripped:
                citation = None
            else:
                if finding.retrieved_rules:
                    retrieved_known = known_citations_from_rules(
                        [item.rule for item in finding.retrieved_rules]
                    )
                    allowed_known = retrieved_known & jurisdiction_known
                else:
                    allowed_known = jurisdiction_known

                if not is_known_citation(stripped, allowed_known):
                    citation = None
                    rule_id = None

        candidate = finding.model_copy(
            update={"citation": citation, "rule_id": rule_id, "original_quote": quote}
        )

        # 3. Second model pass: does the quoted text support this flag under this rule?
        user_content = (
            f"Question: Does the quoted text support this flag under this rule?\n\n"
            f"Flag title: {candidate.title}\n"
            f"Flag explanation: {candidate.explanation}\n"
            f"Rule: {_matched_rule_summary(candidate)}\n"
            f"{terms_block}\n"
            f"Quoted text from document:\n{fence_document(quote)}"
        )
        messages = [
            Message(role="system", content=system_prompt),
            Message(role="user", content=user_content),
        ]
        parsed, responses = call_structured_llm(
            llm, messages, _SelfCheckLLMOutput, step_name="self_check"
        )
        all_responses.extend(responses)

        if parsed.supported:
            verified_findings.append(candidate.model_copy(update={"verified": True}))

    return verified_findings, all_responses
