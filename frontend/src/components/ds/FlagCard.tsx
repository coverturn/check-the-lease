import { useId, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import type { Confidence, Severity, VerificationStatus } from "@/lib/api";
import { CitationChip } from "./CitationChip";
import { FlagCardBase } from "./FlagCardBase";
import { RuleLawDetails } from "./RuleLawDetails";
import {
  formatRuleDate,
  getRuleReviewDate,
  getRuleShortDisplay,
  type LoadedStateRule,
} from "@/lib/rule-display";

export interface FlagCardProps {
  severity: Severity;
  title: string;
  /** @deprecated Kept optional for backwards-compatible callers; not rendered in 4-part layout. */
  whatThisMeans?: string;
  whatYouCanDo?: string;
  explanation?: string;
  quote?: string;
  quoteLang?: string;
  matchedPhrase?: string;
  /** Optional place in the lease, e.g. "Section 4". Renders nothing when absent. */
  location?: string;
  /** Optional plain description of potential cost. Renders nothing when absent. */
  cost?: string;
  citation?: string;
  /** Optional explicit rule object passed by callers that already loaded state rules. */
  rule?: LoadedStateRule | null;
  /** Optional rule ID (metadata only; pass `rule` directly to avoid bundling all state rules). */
  ruleId?: string;
  stateCode?: string;
  confidence?: Confidence;
  verificationStatus?: VerificationStatus;
  /**
   * When true, shows the unverified sentence inside this card (for standalone previews/tests).
   * On the report page this stays false so the not-confirmed warning appears once per page.
   */
  showPerCardUnverifiedNote?: boolean;
  /** @deprecated Alias kept so existing callers compile cleanly. */
  compactUnverifiedTag?: boolean;
  /** Show the "Find free legal help" link once inside "What to do" when stateCode is present. */
  escalated?: boolean;
  showLegalHelpLink?: boolean;
  /** Optional small tag such as "Sample" for standalone previews. */
  exampleLabel?: string;
  /** Visual container mode: white card with coloured left edge (default) or borderless hero inset. */
  cardStyle?: "card" | "hero";
  /** Add the brand hard offset shadow on standalone featured cards (e.g. Home "What you get"). */
  elevated?: boolean;
  /** Heading tag for the finding headline (default h3; use h2 directly under an h1). */
  headingLevel?: "h2" | "h3";
  /** @deprecated Findings are always visible; kept for API compatibility. */
  defaultOpen?: boolean;
  /** @deprecated Findings are always visible; kept for API compatibility. */
  forceOpen?: boolean;
  className?: string;
}

export function FlagCard({
  severity,
  title,
  whatYouCanDo,
  explanation,
  quote,
  quoteLang,
  matchedPhrase,
  location,
  cost,
  citation,
  rule,
  stateCode,
  confidence,
  verificationStatus,
  showPerCardUnverifiedNote = false,
  escalated = false,
  showLegalHelpLink,
  exampleLabel,
  cardStyle = "card",
  elevated = false,
  headingLevel = "h3",
  className,
}: FlagCardProps) {
  const { lang } = useLanguage();
  const t = useT(lang);

  const [lawOpen, setLawOpen] = useState(false);
  const lawPanelId = useId();

  const matchedRule = rule ?? null;
  const resolvedCitation = citation ?? matchedRule?.citation;
  const shortRuleDisplay = matchedRule ? getRuleShortDisplay(matchedRule, lang) : null;
  const shortRuleText = explanation || shortRuleDisplay?.text || "";
  const hasFullLawDetails = Boolean(
    matchedRule &&
      (matchedRule.full ||
        (matchedRule.quotes && matchedRule.quotes.length > 0) ||
        matchedRule.sourceUrl),
  );
  const isRuleProvisional =
    Boolean(matchedRule?.fromAuditedFile) &&
    matchedRule?.status === "confirmed" &&
    matchedRule?.approvalStage === "provisional";
  const rawReviewDate = getRuleReviewDate(matchedRule);
  const formattedReviewDate = formatRuleDate(rawReviewDate, lang);

  // An unconfirmed rule must never display exact wording match certainty.
  const effectiveConfidence: Confidence | undefined =
    verificationStatus === "unverified" && confidence === "high" ? "low" : confidence;

  // While a rule is unconfirmed, the card says so plainly instead of a match-strength line,
  // which readers took as reassurance.
  const matchWords =
    verificationStatus === "unverified"
      ? t("flag_not_confirmed_check")
      : effectiveConfidence === "high"
      ? t("sure_high")
      : effectiveConfidence === "medium"
        ? t("sure_medium")
        : effectiveConfidence === "low"
          ? t("sure_low")
          : null;

  const shouldShowHelpLink = Boolean(
    stateCode && (showLegalHelpLink !== undefined ? showLegalHelpLink : escalated),
  );

  // Only show per-card verification notes for audited statuses, or when explicitly opted in.
  const verificationLine =
    verificationStatus === "unverified"
      ? showPerCardUnverifiedNote
        ? t("flag_status_unverified")
        : null
      : isRuleProvisional
        ? t("state_rule_provisional_note")
        : verificationStatus === "corrected"
          ? t("flag_status_corrected")
          : verificationStatus === "superseded"
            ? t("flag_status_superseded")
            : verificationStatus === "verified"
              ? t("flag_status_verified")
              : null;

  const citationSlot = resolvedCitation ? (
    <CitationChip
      citation={resolvedCitation}
      stateCode={stateCode}
      ruleText={matchedRule?.full ?? matchedRule?.text}
      ruleTextEs={matchedRule?.fullEs}
      quotes={matchedRule?.quotes}
      sourceUrl={matchedRule?.sourceUrl}
      lastChecked={matchedRule?.lastChecked}
      reviewBy={rawReviewDate ?? undefined}
    />
  ) : hasFullLawDetails && matchedRule ? (
    <div>
      <button
        type="button"
        onClick={() => setLawOpen((v) => !v)}
        aria-expanded={lawOpen}
        aria-controls={lawPanelId}
        className="min-h-[44px] inline-flex items-center gap-1.5 bg-transparent border-0 p-0 font-sans text-[length:var(--text-small)] font-semibold text-[var(--action)] underline underline-offset-4 cursor-pointer"
      >
        <span>{lawOpen ? t("citation_hide_rule") : t("citation_view_rule")}</span>
      </button>
      {lawOpen && (
        <div id={lawPanelId}>
          <RuleLawDetails
            fullRule={matchedRule.full}
            fullRuleEs={matchedRule.fullEs}
            citation={matchedRule.citation}
            quotes={matchedRule.quotes}
            sourceUrl={matchedRule.sourceUrl}
            lastChecked={matchedRule.lastChecked}
            reviewBy={rawReviewDate ?? undefined}
            className="mt-2"
          />
        </div>
      )}
    </div>
  ) : stateCode ? (
    <a
      href={`/states/${stateCode.toLowerCase()}`}
      className="inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] font-semibold text-[var(--action)] underline underline-offset-4"
    >
      {t("citation_view_rule")}
    </a>
  ) : null;

  return (
    <FlagCardBase
      severity={severity}
      title={title}
      whatYouCanDo={whatYouCanDo}
      shortRuleText={shortRuleText}
      shortRuleLang={!explanation && shortRuleDisplay?.isEnglishFallback ? "en" : undefined}
      quote={quote}
      quoteLang={quoteLang}
      matchedPhrase={matchedPhrase}
      location={location}
      cost={cost}
      stateCode={stateCode}
      matchWords={matchWords}
      verificationLine={verificationLine}
      provisionalNote={isRuleProvisional ? t("state_rule_provisional_note") : null}
      reviewDateLine={
        formattedReviewDate ? t("rule_changes_on").replace("{date}", formattedReviewDate) : null
      }
      citationSlot={citationSlot}
      showLegalHelpLink={shouldShowHelpLink}
      exampleLabel={exampleLabel}
      cardStyle={cardStyle}
      elevated={elevated}
      headingLevel={headingLevel}
      className={className}
    />
  );
}
