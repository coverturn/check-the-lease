"""Score: compute severity and confidence from pack.yaml weights only. Runs after Self-check."""

from __future__ import annotations

from engine.packs.schema import Pack, Rule
from engine.pipeline.models import ConfidenceLabel, Finding, Severity

# Baseline severity weights derived from rule data (clause category), not from
# the language model's self-reported severity_signal (audit finding 7).
_CLAUSE_TYPE_SEVERITY_WEIGHTS: dict[str, float] = {
    "deposit": 0.85,
    "eviction": 0.90,
    "habitability": 0.90,
    "retaliation": 0.90,
    "fair_housing": 0.90,
    "entry": 0.65,
    "termination": 0.80,
    "fees": 0.65,
    "late_fees": 0.65,
    "rent": 0.70,
    "repairs": 0.70,
    "utilities": 0.60,
    "disclosures": 0.55,
    "notice": 0.65,
    "subletting": 0.55,
    "pets": 0.45,
    "other": 0.45,
}
_UNVERIFIED_SEVERITY_MULTIPLIER = 0.70


def _rule_severity_score(
    matched_rule: Rule | None, *, verified: bool, fallback_signal: float
) -> float:
    """Compute a 0..1 severity score from rule metadata instead of trusting the model."""
    if matched_rule is not None:
        if matched_rule.severity_weight is not None:
            base = matched_rule.severity_weight
        elif matched_rule.clause_types:
            base = max(
                _CLAUSE_TYPE_SEVERITY_WEIGHTS.get(ct.strip().lower(), 0.55)
                for ct in matched_rule.clause_types
            )
        else:
            base = 0.60
    else:
        # Unmatched findings cannot rely on an arbitrary high model signal.
        base = min(fallback_signal, 0.65)
    if not verified:
        base *= _UNVERIFIED_SEVERITY_MULTIPLIER
    return round(max(0.0, min(1.0, base)), 2)


def _unchecked_rule_confidence_cap(pack: Pack) -> float:
    """Highest confidence allowed for a finding built on an unchecked rule."""
    return round(max(0.0, pack.config.scoring.confidence_high_min - 0.01), 2)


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
        matched_rule: Rule | None = None
        if finding.rule_id is not None:
            for item in finding.retrieved_rules:
                if item.rule.id == finding.rule_id:
                    matched_score = item.score
                    matched_rule = item.rule
                    break

        raw_confidence = 0.0
        if matched_score is not None:
            raw_confidence += thresholds.rule_match_weight
            raw_confidence += thresholds.retrieval_weight * matched_score
        if finding.verified:
            raw_confidence += thresholds.verified_weight

        confidence = round(max(0.0, min(1.0, raw_confidence)), 2)
        rule_verification: str | None = None
        approval_stage = finding.approval_stage
        rule_quotes = list(finding.quotes)
        source_url = finding.source_url
        plain_es = finding.plain_es
        full_es = finding.full_es
        gaps = list(finding.gaps)
        if matched_rule is not None:
            if matched_rule.status == "confirmed" and not matched_rule.verification.is_checked:
                rule_verification = "confirmed"
            else:
                rule_verification = matched_rule.verification.status
            if matched_rule.approval_stage is not None:
                approval_stage = matched_rule.approval_stage
            if not matched_rule.is_confirmed or matched_rule.is_stale():
                # A finding can be no surer than the rule it rests on. An unchecked or
                # stale (>120 days) rule can never score "high".
                confidence = min(confidence, _unchecked_rule_confidence_cap(pack))
            if matched_rule.quotes:
                rule_quotes = list(matched_rule.quotes)
            if matched_rule.effective_source_url:
                source_url = matched_rule.effective_source_url
            if matched_rule.plain_es is not None:
                plain_es = matched_rule.plain_es
            if matched_rule.full_es is not None:
                full_es = matched_rule.full_es
            if matched_rule.gaps:
                gaps = list(matched_rule.gaps)
        confidence_label = _label_confidence(confidence, pack)
        severity_score = _rule_severity_score(
            matched_rule,
            verified=finding.verified,
            fallback_signal=finding.severity_signal,
        )
        severity = _label_severity(severity_score, pack)

        scored.append(
            finding.model_copy(
                update={
                    "severity": severity,
                    "confidence": confidence,
                    "confidence_label": confidence_label,
                    "rule_verification": rule_verification,
                    "approval_stage": approval_stage,
                    "quotes": rule_quotes,
                    "source_url": source_url,
                    "plain_es": plain_es,
                    "full_es": full_es,
                    "gaps": gaps,
                }
            )
        )

    return scored
