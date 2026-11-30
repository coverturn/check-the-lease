"""Step 3 (Extract): pull out structured clauses with verbatim quotes from the document."""

from __future__ import annotations

from pydantic import BaseModel, Field

from engine.llm.base import LLMClient, LLMResponse, Message
from engine.packs.schema import Pack
from engine.pipeline.errors import PipelineError
from engine.pipeline.limits import get_document_limits
from engine.pipeline.llm_helpers import (
    call_structured_llm,
    fence_document,
    new_document_fence,
    with_data_fence_instruction,
)
from engine.pipeline.models import Clause, Document, Plan


class _ExtractedClauseItem(BaseModel):
    """One extracted clause returned by the model."""

    clause_type: str = Field(min_length=1)
    label: str = Field(min_length=1)
    value: str = Field(min_length=1)
    original_quote: str = Field(min_length=1)


class _ExtractLLMOutput(BaseModel):
    """Structured schema expected from the Extract model call."""

    clauses: list[_ExtractedClauseItem] = Field(default_factory=list)
    suspected_prompt_injection: bool = False


def _locate_quote(quote: str, document_text: str) -> int | None:
    """Return the character offset of quote in document_text, or None if not found."""
    pos = document_text.find(quote)
    if pos >= 0:
        return pos
    pos_lower = document_text.lower().find(quote.lower())
    return pos_lower if pos_lower >= 0 else None


def extract_clauses(
    document: Document,
    plan: Plan,
    pack: Pack,
    llm: LLMClient,
) -> tuple[list[Clause], list[LLMResponse]]:
    """Extract clauses across every section of the document with verbatim quotes."""
    base_system_prompt = pack.prompt_for("extract")
    allowed_types = set(pack.config.clause_types)
    fallback_type = "other" if "other" in allowed_types else pack.config.clause_types[-1]
    target_types = ", ".join(plan.clause_types or pack.config.clause_types)

    limits = get_document_limits()
    sections = document.sections if document.sections else [document.text]
    if len(sections) > limits.max_sections:
        raise PipelineError(
            f"This document has {len(sections)} sections, over the limit of {limits.max_sections}. "
            "Please upload the lease on its own, without attachments or appendices.",
            code="DOCUMENT_TOO_LONG",
            http_status=413,
        )
    all_clauses: list[Clause] = []
    all_responses: list[LLMResponse] = []
    seen_quotes: set[tuple[str, str]] = set()

    for idx, section in enumerate(sections, start=1):
        fence = new_document_fence()
        system_prompt = with_data_fence_instruction(base_system_prompt, fence=fence)
        section_header = (
            f"Section {idx} of {len(sections)}:\n" if len(sections) > 1 else ""
        )
        user_content = (
            f"Contract type: {pack.config.contract_type}\n"
            f"Target clause types: {target_types}\n"
            f"{section_header}{fence_document(section, fence=fence)}"
        )
        messages = [
            Message(role="system", content=system_prompt),
            Message(role="user", content=user_content),
        ]
        parsed, responses = call_structured_llm(
            llm, messages, _ExtractLLMOutput, step_name="extract"
        )
        all_responses.extend(responses)
        if parsed.suspected_prompt_injection:
            plan.suspected_prompt_injection = True

        for item in parsed.clauses:
            label = item.label.strip()
            quote = item.original_quote.strip()
            if not label or not quote:
                # A blank label or quote is unusable. Skip it instead of crashing the scan.
                continue
            normalised_type = item.clause_type.strip().lower()
            clause_type = normalised_type if normalised_type in allowed_types else fallback_type
            dedup_key = (clause_type, quote.lower())
            if dedup_key in seen_quotes:
                continue
            seen_quotes.add(dedup_key)
            all_clauses.append(
                Clause(
                    clause_type=clause_type,
                    label=label,
                    value=item.value.strip() or "Not specified",
                    original_quote=quote,
                    position=_locate_quote(quote, document.text),
                )
            )
            if len(all_clauses) > limits.max_clauses:
                raise PipelineError(
                    f"This document contains more than {limits.max_clauses} clauses to check in "
                    "one scan. Please upload the lease on its own, without attachments.",
                    code="TOO_MANY_CLAUSES",
                    http_status=413,
                )

    return all_clauses, all_responses
