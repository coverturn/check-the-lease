"""Grounded Q&A over retrieved jurisdiction rules and statute passages.

Privacy rule: question text is never logged and never stored.
"""

from __future__ import annotations

import json
from typing import Any

from pydantic import BaseModel, Field, field_validator

from engine.llm.base import LLMClient, Message
from engine.packs.schema import Pack
from engine.pipeline.citations import is_known_citation, known_citations_from_rules
from engine.pipeline.llm_helpers import (
    DocumentFence,
    call_structured_llm,
    fence_document,
    new_document_fence,
    with_data_fence_instruction,
)
from engine.pipeline.models import Language, RetrievedRule, StatutePassage
from engine.pipeline.text_guard import clean_free_text
from engine.retrieval.base import RuleRetriever

MAX_ASK_SCAN_RESULT_BYTES = 64_000


class AskRequest(BaseModel):
    """Input payload for POST /v1/ask."""

    question: str = Field(min_length=1, max_length=4000)
    state: str = Field(min_length=1, max_length=64)
    scan_result: dict[str, Any] | None = None
    language: Language = "en"

    @field_validator("scan_result")
    @classmethod
    def _cap_scan_result_size(cls, value: dict[str, Any] | None) -> dict[str, Any] | None:
        """Bound optional scan_result JSON size so callers cannot pad Ask prompts."""
        if value is None:
            return None
        encoded = json.dumps(value, separators=(",", ":"), default=str).encode("utf-8")
        if len(encoded) > MAX_ASK_SCAN_RESULT_BYTES:
            raise ValueError("scan_result exceeds maximum allowed size")
        return value


class AskCitation(BaseModel):
    """A verified statute citation supporting an Ask answer."""

    rule_id: str | None = None
    citation: str = Field(min_length=1)
    statute_ref: str | None = None


class AskResponse(BaseModel):
    """Grounded JSON answer returned by POST /v1/ask."""

    answer: str
    citations: list[AskCitation] = Field(default_factory=list)
    answered: bool
    disclaimer: str


class _AskLLMOutput(BaseModel):
    """Structured schema expected from the Ask model call."""

    answer: str = Field(min_length=1)
    citations: list[AskCitation] = Field(default_factory=list)
    answered: bool = True


def _dont_know_message(language: Language) -> str:
    """Return a plain-language fallback when no relevant rules/statutes were retrieved."""
    if language == "es":
        return (
            "No tengo suficiente información verificada sobre las leyes de este estado en los "
            "archivos para responder esa pregunta. Puede consultar a una organización local de "
            "asistencia legal o a un abogado de vivienda."
        )
    return (
        "I do not have enough verified state-law information on file to answer that question. "
        "You may want to check with a local legal aid organisation or a housing attorney."
    )


def _format_retrieved_context(
    rules: list[RetrievedRule],
    passages: list[StatutePassage],
) -> str:
    """Format retrieved rules and statute passages for the Ask prompt."""
    lines: list[str] = ["RETRIEVED RULES:"]
    if not rules:
        lines.append("- None.")
    for item in rules:
        rule = item.rule
        cite = f" | Citation: {rule.citation}" if rule.citation else " | Citation: none"
        lines.append(f"- [{rule.id}] (score {item.score:.2f}) {rule.text}{cite}")

    seen_passages: set[tuple[str, str]] = set()
    all_passages: list[StatutePassage] = []
    for item in rules:
        for passage in item.statute_passages:
            key = (passage.statute_ref, passage.subsection)
            if key not in seen_passages:
                seen_passages.add(key)
                all_passages.append(passage)
    for passage in passages:
        key = (passage.statute_ref, passage.subsection)
        if key not in seen_passages:
            seen_passages.add(key)
            all_passages.append(passage)

    lines.append("\nSTATUTE PASSAGES:")
    if not all_passages:
        lines.append("- None on file.")
    for passage in all_passages:
        sub = f" {passage.subsection}" if passage.subsection else ""
        lines.append(
            f"- [{passage.statute_ref}] ({passage.citation}{sub}, score {passage.score:.2f}): "
            f"{passage.content}"
        )
    return "\n".join(lines)


def _format_scan_summary(
    scan_result: dict[str, Any] | None, *, fence: DocumentFence | None = None
) -> str:
    """Summarise an optional prior scan result without raw document dumps."""
    if not scan_result:
        return ""
    parts: list[str] = []
    summary = scan_result.get("summary")
    if isinstance(summary, str) and summary.strip():
        parts.append(f"Summary: {summary.strip()}")
    key_terms = scan_result.get("key_terms")
    if isinstance(key_terms, list) and key_terms:
        terms = "; ".join(
            f"{t.get('label', '')}: {t.get('value', '')}"
            for t in key_terms
            if isinstance(t, dict)
        )
        if terms:
            parts.append(f"Key terms: {terms}")
    issues = scan_result.get("potential_issues")
    if isinstance(issues, list) and issues:
        issue_lines = "\n".join(
            f"  - [{it.get('severity', '')}] {it.get('title', '')}: {it.get('explanation', '')}"
            for it in issues
            if isinstance(it, dict)
        )
        if issue_lines:
            parts.append(f"Flagged issues:\n{issue_lines}")
    if not parts:
        return ""
    return f"\n\nPRIOR SCAN CONTEXT:\n{fence_document('\n'.join(parts), fence=fence)}"


def answer_question(
    request: AskRequest,
    pack: Pack,
    retriever: RuleRetriever,
    llm: LLMClient,
) -> AskResponse:
    """Retrieve matching rules and statute passages, then produce a grounded answer."""
    disclaimer = pack.disclaimer_for(request.language)
    code = pack.resolve_jurisdiction(request.state)
    rules, passages = retriever.retrieve_for_query(request.question, code)

    if not rules and not passages:
        return AskResponse(
            answer=_dont_know_message(request.language),
            citations=[],
            answered=False,
            disclaimer=disclaimer,
        )

    fence = new_document_fence()
    system_prompt = with_data_fence_instruction(pack.prompt_for("ask"), fence=fence)
    jurisdiction_display = pack.jurisdiction_name(code) if code else request.state
    language_note = (
        "OUTPUT LANGUAGE: Spanish (es)."
        if request.language == "es"
        else "OUTPUT LANGUAGE: English (en)."
    )

    user_content = (
        f"Jurisdiction:\n{fence_document(jurisdiction_display, fence=fence)}\n"
        f"{language_note}\n\n"
        f"{_format_retrieved_context(rules, passages)}"
        f"{_format_scan_summary(request.scan_result, fence=fence)}\n\n"
        f"User question:\n{fence_document(request.question, fence=fence)}"
    )

    messages = [
        Message(role="system", content=system_prompt),
        Message(role="user", content=user_content),
    ]
    parsed, _responses = call_structured_llm(llm, messages, _AskLLMOutput, step_name="ask")

    allowed_citations = known_citations_from_rules([item.rule for item in rules])
    allowed_rule_ids = {item.rule.id for item in rules}
    allowed_refs = {p.statute_ref for p in passages} | {
        ref for item in rules for ref in item.rule.statute_refs
    }

    verified_citations: list[AskCitation] = []
    seen: set[str] = set()
    for cite in parsed.citations:
        if not is_known_citation(cite.citation, allowed_citations):
            continue
        key = cite.citation.strip().lower()
        if key in seen:
            continue
        seen.add(key)
        verified_citations.append(
            AskCitation(
                rule_id=cite.rule_id if cite.rule_id in allowed_rule_ids else None,
                citation=cite.citation.strip(),
                statute_ref=cite.statute_ref if cite.statute_ref in allowed_refs else None,
            )
        )

    # The answer text is checked in code: any sentence naming a statute that was not
    # retrieved, or reading as legal advice, is removed. With nothing left, say so.
    answer, _removed = clean_free_text(parsed.answer, allowed_citations)
    if not parsed.answered or not answer:
        return AskResponse(
            answer=_dont_know_message(request.language),
            citations=[],
            answered=False,
            disclaimer=disclaimer,
        )

    return AskResponse(
        answer=answer,
        citations=verified_citations,
        answered=True,
        disclaimer=disclaimer,
    )
