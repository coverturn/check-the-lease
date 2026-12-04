import { useId, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import type { Confidence, Severity, VerificationStatus } from "@/lib/api";
import { CitationChip } from "./CitationChip";
import { RuleLawDetails } from "./RuleLawDetails";
import {
  formatRuleDate,
  getRuleReviewDate,
  getRuleShortDisplay,
  type LoadedStateRule,
} from "@/lib/rule-loader";
import { cn } from "@/lib/utils";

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
  /** Optional subtle tag such as "Example" for the Home hero / preview. */
  exampleLabel?: string;
  /** Heading tag for the finding headline (default h3; use h2 directly under an h1). */
  headingLevel?: "h2" | "h3";
  /** @deprecated Findings are always visible; kept for API compatibility. */
  defaultOpen?: boolean;
  /** @deprecated Findings are always visible; kept for API compatibility. */
  forceOpen?: boolean;
  className?: string;
}

const SEVERITY_LABEL_KEY: Record<Severity, "sev_high" | "sev_medium" | "sev_low"> = {
  high: "sev_high",
  medium: "sev_medium",
  low: "sev_low",
};

function renderHighlightedQuote(quote: string, highlight?: string) {
  if (!highlight) return quote;
  const idx = quote.toLowerCase().indexOf(highlight.toLowerCase());
  if (idx === -1) return quote;
  const before = quote.slice(0, idx);
  const match = quote.slice(idx, idx + highlight.length);
  const after = quote.slice(idx + highlight.length);
  return (
    <>
      {before}
      <mark className="ctl-highlight-sweep px-1 py-0.5 text-[var(--ink)]">{match}</mark>
      {after}
    </>
  );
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

  const matchWords =
    effectiveConfidence === "high"
      ? t("sure_high")
      : effectiveConfidence === "medium"
        ? t("sure_medium")
        : effectiveConfidence === "low"
          ? t("sure_low")
          : null;

  const isHigh = severity === "high";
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

  return (
    <article
      className={cn(
        "ctl-print-break-avoid border-t border-[var(--border-quiet)] bg-[var(--paper)] pt-6 pb-7 first:border-t-0 first:pt-2",
        isHigh && "border-l-4 border-l-[var(--burgundy)] pl-4 sm:pl-6",
        className,
      )}
    >
      {/* Top status row: one status label per finding, one accent colour (--burgundy) for risk */}
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-center gap-3">
          {exampleLabel && (
            <span className="font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink-2)]">
              {exampleLabel}
            </span>
          )}
          <span
            data-testid="finding-status-label"
            className={cn(
              "inline-flex items-center gap-2 font-sans text-[length:var(--text-small)] font-semibold",
              isHigh ? "text-[var(--burgundy)]" : "text-[var(--ink-2)]",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "inline-block h-2 w-2 rounded-full",
                isHigh ? "bg-[var(--burgundy)]" : "bg-[var(--ink-2)]",
              )}
            />
            {t(SEVERITY_LABEL_KEY[severity])}
          </span>
        </div>

        {matchWords && (
          <span
            data-testid="finding-match-note"
            className="font-sans text-[length:var(--text-small)] text-[var(--ink-2)]"
          >
            {matchWords}
          </span>
        )}
      </div>

      {/* Part 1: Plain headline */}
      {headingLevel === "h2" ? (
        <h2 className="ctl-h3 m-0 text-[var(--ink)]">{title}</h2>
      ) : (
        <h3 className="ctl-h3 m-0 text-[var(--ink)]">{title}</h3>
      )}

      {verificationLine && (
        <p data-testid="flag-verification-line" className="ctl-small m-0 mt-2 text-[var(--ink-2)]">
          {verificationLine}
        </p>
      )}

      {!verificationLine && isRuleProvisional && (
        <p data-testid="flag-provisional-note" className="ctl-small m-0 mt-2 text-[var(--ink-2)]">
          {t("state_rule_provisional_note")}
        </p>
      )}

      {formattedReviewDate && (
        <p data-testid="flag-review-date" className="ctl-small m-0 mt-1 text-[var(--ink-2)]">
          {t("rule_changes_on").replace("{date}", formattedReviewDate)}
        </p>
      )}

      {/* Part 2: "Your lease says" next to "The law says" (side by side on desktop, stacked on phones, always visible) */}
      <div
        className={cn(
          "mt-5 grid grid-cols-1 gap-5",
          quote && "md:grid-cols-2 md:gap-8",
        )}
      >
        {quote && (
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-baseline gap-2">
              <span className="font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
                {t("flag_quote_heading")}
              </span>
              {location && (
                <span
                  data-testid="finding-location"
                  className="font-sans text-[length:var(--text-small)] text-[var(--ink-2)]"
                >
                  · {location}
                </span>
              )}
            </div>
            <blockquote
              lang={quoteLang}
              className="m-0 border-l-2 border-[var(--ink)] pl-3.5 font-serif text-[length:var(--text-body)] italic leading-relaxed text-[var(--ink)]"
            >
              “{renderHighlightedQuote(quote, matchedPhrase)}”
            </blockquote>
          </div>
        )}

        <div className="min-w-0">
          <div className="mb-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
            {t("flag_law_heading")}
          </div>
          {shortRuleText && (
            <p
              lang={!explanation && shortRuleDisplay?.isEnglishFallback ? "en" : undefined}
              className="ctl-body m-0 text-[var(--ink)]"
            >
              {shortRuleText}
            </p>
          )}

          <div className="mt-2">
            {resolvedCitation ? (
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
            ) : null}
          </div>
        </div>
      </div>

      {/* Part 3: "What it could cost" (rendered ONLY when present) */}
      {cost && (
        <div data-testid="finding-cost" className="mt-5 border-t border-[var(--border-quiet)] pt-4">
          <div className="mb-1 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
            {t("flag_cost_heading")}
          </div>
          <p className="ctl-body m-0 text-[var(--ink)]">{cost}</p>
        </div>
      )}

      {/* Part 4: "What to do" (+ at most one "Find free legal help" link per card) */}
      {(whatYouCanDo || shouldShowHelpLink) && (
        <div data-testid="finding-what-to-do" className="mt-5 border-t border-[var(--border-quiet)] pt-4">
          <div className="mb-1 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
            {t("flag_what_to_do_heading")}
          </div>
          {whatYouCanDo && <p className="ctl-body m-0 text-[var(--ink)]">{whatYouCanDo}</p>}
          {shouldShowHelpLink && stateCode && (
            <p className="m-0 mt-1">
              <a
                href={`/states/${stateCode.toLowerCase()}#legalaid-heading`}
                className="inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] font-semibold text-[var(--action)] underline underline-offset-4"
              >
                {t("flag_get_help_link")}
              </a>
            </p>
          )}
        </div>
      )}
    </article>
  );
}
