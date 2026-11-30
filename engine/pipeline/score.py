"""Step 5 (Score): compute severity and confidence from pack.yaml thresholds only."""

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
    """Score severity and confidence for each finding using thresholds from pack.yaml."""
    thresholds = pack.config.scoring
    scored: list[Finding] = []

    for finding in findings:
        top_retrieval = max((item.score for item in finding.retrieved_rules), default=0.0)
        raw_confidence = thresholds.base_confidence + (thresholds.retrieval_weight * top_retrieval)
        if finding.citation and finding.citation.strip():
            raw_confidence += thresholds.citation_bonus
        if finding.original_quote and finding.original_quote.strip():
            raw_confidence += thresholds.quote_bonus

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
