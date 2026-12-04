"""Step 7 (Escalate): mark findings for professional review and emit scan-level warnings."""

from __future__ import annotations

from engine.packs.schema import Pack
from engine.pipeline.models import Document, Finding, Plan

UNCHECKED_RULE_REASON = (
    "We have not yet checked this rule against the law. Consider having this clause "
    "checked by a qualified professional."
)
STALE_RULE_REASON = (
    "Due for a re-check: this rule was last checked against the law more than 120 days ago."
)


def escalate_findings(
    findings: list[Finding],
    plan: Plan,
    document: Document,
    pack: Pack,
    clause_count: int | None = None,
) -> tuple[list[Finding], list[str]]:
    """Apply code-only escalation rules to findings and produce scan-level warnings."""
    thresholds = pack.config.scoring
    escalated_findings: list[Finding] = []

    for finding in findings:
        reasons: list[str] = []
        if (
            finding.confidence < thresholds.low_confidence_escalate_below
            or finding.confidence_label == "low"
        ):
            reasons.append(
                "Low confidence. Consider having this clause checked by a qualified professional."
            )
        if not finding.verified:
            reasons.append(
                "This flag could not be double-checked automatically. Consider having "
                "this clause checked by a qualified professional."
            )
        if finding.rule_verification in ("unverified", "not_confirmed", "superseded", "retired"):
            reasons.append(UNCHECKED_RULE_REASON)
        elif finding.rule_id is not None:
            matched_rule = next(
                (item.rule for item in finding.retrieved_rules if item.rule.id == finding.rule_id),
                None,
            )
            if matched_rule is not None and matched_rule.is_stale():
                reasons.append(STALE_RULE_REASON)
        if finding.severity == "high":
            reasons.append(
                "High-severity issue. Consider having a housing attorney or local legal aid "
                "review this clause."
            )

        escalated_findings.append(
            finding.model_copy(
                update={
                    "escalated": bool(reasons),
                    "escalation_reasons": reasons,
                }
            )
        )

    warnings: list[str] = []
    if not plan.is_target_contract:
        warnings.append(
            f"This document does not appear to be a {pack.config.contract_type}. "
            "Results may not apply. Consider having a qualified professional review it."
        )

    if plan.jurisdiction_mismatch:
        selected = plan.user_jurisdiction or "unknown"
        detected = plan.detected_jurisdiction or "another jurisdiction"
        warnings.append(
            f"Jurisdiction mismatch: the document points to {detected}, while you selected "
            f"{selected}. Confirm the right jurisdiction before relying on these rules."
        )
    elif plan.jurisdiction is None:
        warnings.append(
            "Unknown jurisdiction: no matching rule set is on file for the selected jurisdiction. "
            "Check local laws with a local legal aid organisation or housing attorney."
        )

    if document.char_count < thresholds.min_document_chars:
        warnings.append(
            "Very little text was extracted from this document. Important clauses or pages "
            "may be missing."
        )

    if (
        plan.is_target_contract
        and clause_count == 0
        and document.char_count >= thresholds.min_document_chars
    ):
        warnings.append(
            "No clauses could be read from this document, so nothing was checked. "
            "This does not mean the document is free of problems."
        )

    if plan.suspected_prompt_injection:
        warnings.append(
            "Suspected prompt injection: this document contains text that looks like "
            "instructions aimed at the automated reader. Review results carefully."
        )

    return escalated_findings, warnings
