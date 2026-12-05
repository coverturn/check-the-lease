"""Step 6 (Self-check): code citation/quote checks then bounded-concurrent LLM verification."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

from opentelemetry import context as otel_context
from pydantic import BaseModel

from engine.llm.base import LLMClient, LLMResponse, Message
from engine.packs.schema import Pack
from engine.pipeline.citations import (
    is_known_citation,
    known_citations,
    known_citations_from_rules,
    quote_appears_in_lease,
)
from engine.pipeline.errors import StepValidationError
from engine.pipeline.llm_helpers import (
    call_structured_llm,
    fence_document,
    new_document_fence,
    with_data_fence_instruction,
)
from engine.pipeline.models import Clause, Decision, DecisionReason, Document, Finding, Plan
from engine.tracing.otel import run_in_otel_context

DEFAULT_MAX_CONCURRENCY = 4


class _SelfCheckLLMOutput(BaseModel):
    """Structured schema expected from the per-finding Self-check model call."""

    supported: bool
    conflicts_with_rule: bool = True
    is_omission_only: bool = False
    reason: str = ""


def _matched_rule_summary(finding: Finding) -> str:
    """Describe the matched rule (or retrieved rules) for the verification prompt."""
    if finding.rule_id:
        for item in finding.retrieved_rules:
            if item.rule.id == finding.rule_id:
                cite = f" ({item.rule.citation})" if item.rule.citation else ""
                return f"[{item.rule.id}] {item.rule.text}{cite}"
    # No arbitrary fallback: an unmatched finding is checked against no rule, not
    # against whichever rule happened to be retrieved first.
    return "No specific rule was matched to this flag."


def _verify_one_candidate(
    candidate: Finding,
    *,
    system_prompt: str,
    terms_block: str,
    llm: LLMClient,
) -> tuple[Finding | None, list[LLMResponse]]:
    """Run the second model pass for a single code-verified candidate finding."""
    fence = new_document_fence()
    fenced_system = with_data_fence_instruction(system_prompt, fence=fence)
    quote = candidate.original_quote or ""
    flag_block = (
        f"Flag title: {candidate.title}\n"
        f"Flag explanation: {candidate.explanation}\n"
        f"Quoted text from document:\n{quote}"
    )
    fenced_terms = (
        f"\nOther extracted document terms (for cross-clause arithmetic such as deposit vs "
        f"monthly rent):\n{fence_document(terms_block, fence=fence)}\n"
        if terms_block
        else ""
    )
    user_content = (
        f"Question: Does the quoted lease text actively CONFLICT with this rule "
        f"(and NOT merely comply with it, fall within an explicit statutory exception, "
        f"or merely stay silent/omit mentioning the rule)?\n\n"
        f"Rule: {_matched_rule_summary(candidate)}\n"
        f"{fenced_terms}\n"
        f"Derived flag and quoted text:\n{fence_document(flag_block, fence=fence)}"
    )
    messages = [
        Message(role="system", content=fenced_system),
        Message(role="user", content=user_content),
    ]
    try:
        parsed, responses = call_structured_llm(
            llm, messages, _SelfCheckLLMOutput, step_name="self_check"
        )
    except StepValidationError:
        # The checker gave unusable output twice. Keep the finding, marked unverified,
        # so it is scored lower and sent for review. Dropping it would hide a possible
        # issue, and failing the whole scan would waste every call already paid for.
        # Provider and rate-limit errors are not caught: those affect the whole scan.
        return candidate.model_copy(update={"verified": False}), []
    if parsed.supported and parsed.conflicts_with_rule and not parsed.is_omission_only:
        return candidate.model_copy(update={"verified": True}), responses
    return None, responses


def _note(
    decisions: list[Decision] | None,
    reason: DecisionReason,
    finding: Finding,
    *,
    kept: bool,
) -> None:
    """Record what happened to a finding in this step, with no lease text."""
    if decisions is not None:
        decisions.append(
            Decision(
                stage="self_check",
                reason=reason,
                clause_type=finding.clause.clause_type,
                rule_id=finding.rule_id,
                kept=kept,
            )
        )


def self_check_findings(
    findings: list[Finding],
    document: Document,
    plan: Plan,
    pack: Pack,
    llm: LLMClient,
    clauses: list[Clause] | None = None,
    *,
    max_concurrency: int = DEFAULT_MAX_CONCURRENCY,
    decisions: list[Decision] | None = None,
) -> tuple[list[Finding], list[LLMResponse]]:
    """Verify citations and quotes in code, then run bounded-concurrent LLM verification.

    Drops any finding whose quote cannot be verified in the document or that the
    second model pass rejects, preserving exact input order. A finding the checker
    could not judge is kept and marked unverified.
    """
    system_prompt = pack.prompt_for("self_check")
    jurisdiction_known = known_citations(plan.jurisdiction, pack)

    terms_parts: list[str] = []
    header = document.text[:500].strip()
    if header:
        terms_parts.append(f"Document header (property / landlord details):\n{header}")
    if clauses:
        terms_parts.append(
            "Extracted terms:\n"
            + "\n".join(f"- {c.label} ({c.clause_type}): {c.value}" for c in clauses)
        )
    terms_block = "\n\n".join(terms_parts)

    # 1 & 2. Fast deterministic code checks first, preserving exact order.
    candidates: list[Finding] = []
    for finding in findings:
        quote = (finding.original_quote or "").strip()
        if not quote or not quote_appears_in_lease(quote, document.text):
            _note(decisions, "quote_not_in_document", finding, kept=False)
            continue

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

        candidates.append(
            finding.model_copy(
                update={"citation": citation, "rule_id": rule_id, "original_quote": quote}
            )
        )

    if not candidates:
        return [], []

    # 3. Second model pass per surviving candidate with bounded concurrency.
    def verify(candidate: Finding) -> tuple[Finding | None, list[LLMResponse]]:
        return _verify_one_candidate(
            candidate, system_prompt=system_prompt, terms_block=terms_block, llm=llm
        )

    if max_concurrency <= 1 or len(candidates) <= 1:
        ordered_outputs = [verify(candidate) for candidate in candidates]
    else:
        workers = min(max_concurrency, len(candidates))
        parent_ctx = otel_context.get_current()
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = [
                pool.submit(run_in_otel_context, parent_ctx, verify, candidate)
                for candidate in candidates
            ]
            ordered_outputs = [future.result() for future in futures]

    verified_findings: list[Finding] = []
    all_responses: list[LLMResponse] = []
    for candidate, (verified, responses) in zip(candidates, ordered_outputs, strict=True):
        all_responses.extend(responses)
        if verified is None:
            _note(decisions, "checker_rejected", candidate, kept=False)
            continue
        reason: DecisionReason = (
            "finding_verified" if verified.verified else "checker_unusable_kept_unverified"
        )
        _note(decisions, reason, verified, kept=True)
        verified_findings.append(verified)

    return verified_findings, all_responses
