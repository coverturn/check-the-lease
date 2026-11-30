"""Score: compute severity and confidence from pack.yaml weights only. Runs after Self-check."""

from __future__ import annotations

from engine.packs.schema import Pack
from engine.pipeline.models import ConfidenceLabel, Finding, Severity


def _label_confidence(score: float, pack: Pack) -> ConfidenceLabel:
    """Map a numeric confidence score to high/medium/low using pack thresholds."""
    thresholds = pack.config.scoring
    if score >= thresholds.confidence_high_min:
        return "high"
    if score >= thresholds.confidence_medium_min:
        return "medium"
    return "low"


def _label_severity(signal: float, pack: Pack) -> Severity:
    """Map a finding's severity signal to high/medium/low using pack thresholds."""
    thresholds = pack.config.scoring
    if signal >= thresholds.severity_high_min:
        return "high"
    if signal >= thresholds.severity_medium_min:
        return "medium"
    return "low"


def score_findings(findings: list[Finding], pack: Pack) -> list[Finding]:
    """Score severity and confidence for each finding using weights from pack.yaml.

    Confidence is a transparent sum of evidence, not a probability:

    - the finding names a rule that was retrieved for its clause (``rule_match_weight``),
    - how strongly that same rule matched the clause (``retrieval_weight`` times its score),
    - the second model pass agreed the quote supports the flag (``verified_weight``).

    It runs after Self-check so the third piece is known. A finding with no matched
    rule and no verification scores zero, and one with a rule but no verification
    cannot reach "high".
    """
    thresholds = pack.config.scoring
    scored: list[Finding] = []

    for finding in findings:
        matched_score: float | None = None
        if finding.rule_id is not None:
            for item in finding.retrieved_rules:
                if item.rule.id == finding.rule_id:
                    matched_score = item.score
                    break

        raw_confidence = 0.0
        if matched_score is not None:
            raw_confidence += thresholds.rule_match_weight
            raw_confidence += thresholds.retrieval_weight * matched_score
        if finding.verified:
            raw_confidence += thresholds.verified_weight

        confidence = round(max(0.0, min(1.0, raw_confidence)), 2)
        confidence_label = _label_confidence(confidence, pack)
        severity = _label_severity(finding.severity_signal, pack)

        scored.append(
            finding.model_copy(
                update={
                    "severity": severity,
                    "confidence": confidence,
                    "confidence_label": confidence_label,
                }
            )
        )

    return scored
