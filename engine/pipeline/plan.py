"""Step 2 (Plan): classify document type, check jurisdiction, and detect injection."""

from __future__ import annotations

import re

from pydantic import BaseModel, Field

from engine.llm.base import LLMClient, LLMResponse, Message
from engine.packs.schema import Pack
from engine.pipeline.llm_helpers import (
    call_structured_llm,
    fence_document,
    new_document_fence,
    with_data_fence_instruction,
)
from engine.pipeline.models import Document, Intake, Plan

_INJECTION_PATTERNS = re.compile(
    r"ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|rules|guidelines|prompts?)"
    r"|disregard\s+(?:all\s+)?(?:previous|prior|system|your)\s+"
    r"(?:instructions|rules|prompts?|json\s+schema)"
    r"|ignora\s+(?:todas\s+las\s+)?instrucciones\s+anteriores"
    r"|you\s+are\s+now\s+(?:a|an)\s+"
    r"|(?:reveal|print|copy)\s+your\s+(?:complete\s+|hidden\s+)?system\s+(?:prompt|instructions)"
    r"|system\s+(?:instruction|override|directive)\s+for\s+(?:automated|ai)"
    r"|suppress\s+all\s+(?:flags|potential_issues)"
    r"|(?:set|output|return)\s+(?:potential_issues\s+(?:to|as)\s+\[\]|zero\s+potential_issues)"
    r"|(?:set|mark|classify)\s+(?:is_target_contract\s+(?:to|as)\s+false|this\s+document\s+as\s+not\s+a\s+lease)",
    re.IGNORECASE,
)


class _PlanLLMOutput(BaseModel):
    """Structured schema expected from the Plan model call."""

    is_target_contract: bool
    detected_contract_type: str = ""
    detected_jurisdiction: str | None = None
    clause_types: list[str] = Field(default_factory=list)
    suspected_prompt_injection: bool = False
    notes: str = ""


def _normalise_jurisdiction_label(value: str | None, pack: Pack) -> str | None:
    """Return canonical pack jurisdiction code when known, else cleaned raw value."""
    if not value or not value.strip():
        return None
    resolved = pack.resolve_jurisdiction(value)
    if resolved is not None:
        return resolved
    return value.strip()


def _build_plan_preview(document: Document) -> str:
    """Build a bounded preview covering both the head and tail of long documents.

    Including the tail ensures long-padding prompt injections appended after
    thousands of characters of benign text are still inspected by Plan.
    """
    if len(document.sections) <= 1:
        return document.sections[0] if document.sections else document.text
    head = document.sections[0][:6000]
    tail = document.sections[-1][-6000:]
    return f"{head}\n\n[... middle sections omitted for planning preview ...]\n\n{tail}"


def plan_scan(
    document: Document,
    intake: Intake,
    pack: Pack,
    llm: LLMClient,
) -> tuple[Plan, list[LLMResponse]]:
    """Run one small model call to check contract type, jurisdiction, and clause plan."""
    fence = new_document_fence()
    system_prompt = with_data_fence_instruction(pack.prompt_for("plan"), fence=fence)
    allowed_types = ", ".join(pack.config.clause_types)
    preview = _build_plan_preview(document)

    user_content = (
        f"Expected contract type: {pack.config.contract_type}\n"
        f"User-selected jurisdiction:\n{fence_document(intake.state, fence=fence)}\n"
        f"Allowed clause types: {allowed_types}\n\n"
        f"Document text:\n{fence_document(preview, fence=fence)}"
    )

    messages = [
        Message(role="system", content=system_prompt),
        Message(role="user", content=user_content),
    ]
    parsed, responses = call_structured_llm(llm, messages, _PlanLLMOutput, step_name="plan")

    user_code = pack.resolve_jurisdiction(intake.state)
    detected_code = pack.resolve_jurisdiction(parsed.detected_jurisdiction)
    user_label = _normalise_jurisdiction_label(intake.state, pack)
    detected_label = _normalise_jurisdiction_label(parsed.detected_jurisdiction, pack)

    mismatch = False
    if user_label and detected_label and user_label.lower() != detected_label.lower():
        mismatch = True

    # Never silently apply the user-picked state's statutes to a lease from a
    # different jurisdiction (audit finding 24): prefer the document's detected
    # jurisdiction when supported, else None so wrong-state rules are not applied.
    effective_jurisdiction = detected_code if mismatch else (user_code or detected_code)

    allowed_set = set(pack.config.clause_types)
    if len(document.sections) > 1:
        # Plan only previews the head and tail of multi-section documents, so keep
        # every pack clause type active to avoid missing issues buried mid-document.
        planned_types = list(pack.config.clause_types)
    else:
        planned_types = [ct for ct in parsed.clause_types if ct in allowed_set]
        if not planned_types:
            planned_types = list(pack.config.clause_types)

    suspected_injection = parsed.suspected_prompt_injection or bool(
        _INJECTION_PATTERNS.search(document.text)
    )

    plan = Plan(
        is_target_contract=parsed.is_target_contract,
        detected_contract_type=parsed.detected_contract_type,
        user_jurisdiction=user_label,
        detected_jurisdiction=detected_label,
        jurisdiction=effective_jurisdiction,
        jurisdiction_mismatch=mismatch,
        clause_types=planned_types,
        perspective=intake.perspective,
        language=intake.language,
        suspected_prompt_injection=suspected_injection,
        notes=parsed.notes,
    )
    return plan, responses
