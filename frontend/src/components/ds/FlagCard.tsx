import { useEffect, useId, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import type { Confidence, Severity, VerificationStatus } from "@/lib/api";
import { QuoteBlock } from "./QuoteBlock";
import { CitationChip } from "./CitationChip";
import { RuleLawDetails } from "./RuleLawDetails";
import { findRuleById, type StateRule } from "@/lib/states";
import { formatRuleDate, getRuleReviewDate, getRuleShortDisplay } from "@/lib/rule-loader";
import { cn } from "@/lib/utils";

export interface FlagCardProps {
  severity: Severity;
  title: string;
  whatThisMeans?: string;
  whatYouCanDo?: string;
  explanation?: string;
  quote?: string;
  quoteLang?: string;
  matchedPhrase?: string;
  citation?: string;
  /** The rule this flag rests on. Used to show that rule's own text, not another rule that shares the statute. */
  ruleId?: string;
  /** Optional explicit rule object (useful in tests or when passed directly from an audited rule). */
  rule?: StateRule;
  stateCode?: string;
  confidence?: Confidence;
  verificationStatus?: VerificationStatus;
  /** Show a compact two-word unconfirmed tag when the page already carries one top-level notice. */
  compactUnverifiedTag?: boolean;
  escalated?: boolean;
  defaultOpen?: boolean;
  /** Force details open (e.g. during print mode). */
  forceOpen?: boolean;
  className?: string;
}

const SEVERITY_META: Record<
  Severity,
  {
    badgeClasses: string;
    topBarClass: string;
    labelKey: "sev_high" | "sev_medium" | "sev_low";
  }
> = {
  high: {
    badgeClasses: "bg-[var(--burgundy)] text-[var(--paper)] border-[var(--ink)]",
    topBarClass: "border-t-[6px] border-t-[var(--burgundy)]",
    labelKey: "sev_high",
  },
  medium: {
    badgeClasses: "bg-[var(--clay)] text-[var(--ink)] border-[var(--ink)]",
    topBarClass: "border-t-[6px] border-t-[var(--clay)]",
    labelKey: "sev_medium",
  },
  low: {
    badgeClasses: "bg-[var(--navy)] text-[var(--paper)] border-[var(--ink)]",
    topBarClass: "border-t-[6px] border-t-[var(--navy)]",
    labelKey: "sev_low",
  },
};

function SeverityIcon({ severity }: { severity: Severity }) {
  if (severity === "high") {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M8 2L14.5 13.5H1.5L8 2Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path d="M8 6.5V9.5M8 11.5V12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (severity === "medium") {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.8" />
        <path d="M8 5V8.5M8 11V11.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 7V11M8 4.8V5.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function FlagCard({
  severity,
  title,
  whatThisMeans,
  whatYouCanDo,
  explanation,
  quote,
  quoteLang,
  matchedPhrase,
  citation,
  ruleId,
  rule: explicitRule,
  stateCode,
  confidence,
  verificationStatus,
  compactUnverifiedTag = false,
  escalated = false,
  defaultOpen = false,
  forceOpen = false,
  className,
}: FlagCardProps) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const meta = SEVERITY_META[severity];

  const [detailsOpen, setDetailsOpen] = useState(defaultOpen);
  const [printing, setPrinting] = useState(false);
  const [lawOpen, setLawOpen] = useState(false);
  const [sureOpen, setSureOpen] = useState(false);
  const detailsPanelId = useId();
  const lawPanelId = useId();
  const sureTipId = useId();

  useEffect(() => {
    const onBeforePrint = () => setPrinting(true);
    const onAfterPrint = () => setPrinting(false);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, []);

  const showDetails = detailsOpen || printing || forceOpen;

  const matchedRule = explicitRule ?? findRuleById(ruleId);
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
    matchedRule?.status === "confirmed" && matchedRule?.approvalStage === "provisional";
  const rawReviewDate = getRuleReviewDate(matchedRule);
  const formattedReviewDate = formatRuleDate(rawReviewDate, lang);

  // Day-12 rule: an unconfirmed rule must never show Match: Exact.
  const effectiveConfidence: Confidence | undefined =
    verificationStatus === "unverified" && confidence === "high" ? "low" : confidence;

  const sureWord =
    effectiveConfidence === "high"
      ? t("sure_high")
      : effectiveConfidence === "medium"
        ? t("sure_medium")
        : effectiveConfidence === "low"
          ? t("sure_low")
          : null;

  const sureTip =
    effectiveConfidence === "high"
      ? t("sure_high_tip")
      : effectiveConfidence === "medium"
        ? t("sure_medium_tip")
        : effectiveConfidence === "low"
          ? t("sure_low_tip")
          : null;

  const isHigh = severity === "high";
  const hasDetails = Boolean(quote || resolvedCitation || shortRuleText || hasFullLawDetails);

  return (
    <article
      className={cn(
        "ctl-print-break-avoid overflow-hidden rounded-[var(--radius-md)] border-2 border-[var(--ink)]",
        isHigh ? "bg-[var(--tint-burgundy)]" : "bg-[var(--paper)]",
        !isHigh && meta.topBarClass,
        className,
      )}
    >
      {/* Top row: burgundy header band for high risk; clean row for medium/low */}
      <div
        data-surface={isHigh ? "dark" : "light"}
        className={cn(
          "flex flex-wrap items-center justify-between gap-2",
          isHigh
            ? "border-b-2 border-[var(--ink)] bg-[var(--burgundy)] px-5 py-3 text-[var(--on-dark)] sm:px-6"
            : "px-5 pt-5 pb-2 sm:px-6 sm:pt-6",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border-2 px-3 py-1 font-mono text-[length:var(--text-label)] font-semibold uppercase tracking-[var(--tracking-label)]",
              isHigh
                ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--burgundy)]"
                : meta.badgeClasses,
            )}
          >
            <SeverityIcon severity={severity} />
            <span>{t(meta.labelKey)}</span>
          </span>

          {compactUnverifiedTag && verificationStatus === "unverified" && (
            <span
              data-testid="flag-unconfirmed-tag"
              className={cn(
                "inline-flex items-center rounded-[var(--radius-pill)] border-2 px-2.5 py-0.5 font-mono text-[length:var(--text-label)] font-semibold uppercase tracking-[var(--tracking-label)]",
                isHigh
                  ? "border-[var(--sun)] bg-[var(--sun)] text-[var(--ink)]"
                  : "border-[var(--ink)] bg-[var(--sun)] text-[var(--ink)]",
              )}
            >
              {t("flag_status_unverified_tag")}
            </span>
          )}
        </div>

        {sureWord && sureTip && (
          <button
            type="button"
            onClick={() => setSureOpen((v) => !v)}
            aria-expanded={sureOpen}
            aria-controls={sureTipId}
            className={cn(
              "min-h-[44px] inline-flex items-center gap-1.5 bg-transparent border-0 px-2 font-mono text-[length:var(--text-label)] uppercase tracking-[var(--tracking-label)] underline underline-offset-4 cursor-pointer",
              isHigh ? "text-[var(--on-dark)]" : "text-[var(--ink-2)]",
            )}
          >
            <span>
              {t("sure_label")}: {sureWord}
            </span>
          </button>
        )}
      </div>

      <div className="p-5 sm:p-6">
        {sureOpen && sureTip && (
          <p
            id={sureTipId}
            className="ctl-small m-0 mb-3 rounded-[var(--radius-sm)] border border-[var(--border-quiet)] bg-[var(--paper)] px-3.5 py-2.5 text-[var(--ink)]"
          >
            {sureTip}
          </p>
        )}

        {/* 1. Headline: what the lease says, then the rule */}
        <h3 className="ctl-h3 m-0 mb-3 text-[var(--ink)]">{title}</h3>

        {/* Standalone verification line when compact tag mode is not active, or when superseded/confirmed */}
        {verificationStatus && !(compactUnverifiedTag && verificationStatus === "unverified") && (
          <p data-testid="flag-verification-line" className="ctl-small m-0 mb-3 text-[var(--ink-2)]">
            {verificationStatus === "unverified" ? (
              <>
                {t("flag_status_unverified")}
                {stateCode && (
                  <>
                    {" "}
                    <a
                      href={`/states/${stateCode.toLowerCase()}#legalaid-heading`}
                      className="font-semibold text-[var(--action)] underline underline-offset-4"
                    >
                      {t("flag_get_help_link")}
                    </a>
                  </>
                )}
              </>
            ) : isRuleProvisional ? (
              t("state_rule_provisional_note")
            ) : verificationStatus === "corrected" ? (
              t("flag_status_corrected")
            ) : verificationStatus === "superseded" ? (
              t("flag_status_superseded")
            ) : (
              t("flag_status_verified")
            )}
          </p>
        )}

        {!verificationStatus && isRuleProvisional && (
          <p data-testid="flag-provisional-note" className="ctl-small m-0 mb-3 text-[var(--ink-2)]">
            {t("state_rule_provisional_note")}
          </p>
        )}

        {formattedReviewDate && (
          <p data-testid="flag-review-date" className="ctl-small m-0 mb-3 text-[var(--ink-2)]">
            {t("rule_changes_on").replace("{date}", formattedReviewDate)}
          </p>
        )}

        {/* 2. What this means (one sentence) */}
        {whatThisMeans && (
          <div className="mb-3">
            <div className="ctl-label mb-1 text-[var(--ink-2)]">{t("flag_what_this_means")}</div>
            <p className="ctl-body m-0 text-[var(--ink)]">{whatThisMeans}</p>
          </div>
        )}

        {/* 3. What you can do (matching question + link to free legal help) */}
        {whatYouCanDo && (
          <div className="mb-4 rounded-[var(--radius-sm)] border border-[var(--border-quiet)] bg-[var(--paper)] px-4 py-3">
            <div className="ctl-label mb-1 text-[var(--action)]">{t("flag_what_you_can_do")}</div>
            <p className="ctl-body m-0 text-[var(--ink)]">
              {whatYouCanDo}
              {stateCode && (
                <>
                  {" "}
                  <a
                    href={`/states/${stateCode.toLowerCase()}#legalaid-heading`}
                    className="font-semibold text-[var(--action)] underline underline-offset-4"
                  >
                    {t("flag_get_help_link")}
                  </a>
                </>
              )}
            </p>
          </div>
        )}

        {/* 4. Quote, rule, and law behind tap (open by default on card 1) */}
        {hasDetails && (
          <div>
            <button
              type="button"
              onClick={() => setDetailsOpen((v) => !v)}
              aria-expanded={detailsOpen}
              aria-controls={detailsPanelId}
              className="ctl-pressable min-h-[44px] inline-flex items-center gap-2 rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper)] px-4 py-2 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] shadow-[var(--shadow-control)] hover:bg-[var(--tint-sun)] cursor-pointer ctl-no-print"
            >
              <span>{detailsOpen ? t("flag_hide_why") : t("flag_show_why")}</span>
              <span aria-hidden="true">{detailsOpen ? "−" : "+"}</span>
            </button>

            {showDetails && (
              <div id={detailsPanelId} className="mt-4 flex flex-col gap-4">
              <div className={cn("grid gap-4", quote ? "md:grid-cols-2" : "grid-cols-1")}>
                {quote && (
                  <QuoteBlock
                    quote={quote}
                    quoteLang={quoteLang}
                    highlight={matchedPhrase}
                    label={t("flag_quote_heading")}
                  />
                )}

                <div className="flex flex-col justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-quiet)] bg-[var(--paper)] p-4">
                  <div>
                    <div className="ctl-label mb-1.5 text-[var(--ink-2)]">{t("flag_law_heading")}</div>
                    <p
                      lang={!explanation && shortRuleDisplay?.isEnglishFallback ? "en" : undefined}
                      className="ctl-body m-0 text-[var(--ink)]"
                    >
                      {shortRuleText}
                    </p>
                  </div>

                  {resolvedCitation ? (
                    <div className="pt-1">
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
                    </div>
                  ) : hasFullLawDetails && matchedRule ? (
                    <div className="pt-1">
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
                  ) : null}
                </div>
              </div>

              {escalated && (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border-2 border-[var(--burgundy)] bg-[var(--paper)] px-4 py-3 text-[var(--ink)]"
                >
                  <span
                    aria-hidden="true"
                    className="font-mono text-[length:var(--text-small)] font-bold text-[var(--burgundy)]"
                  >
                    !
                  </span>
                  <p className="m-0 font-sans text-[length:var(--text-small)] font-medium text-[var(--ink)]">
                    {t("flag_get_help_note")}
                    {stateCode && (
                      <>
                        {" "}
                        <a
                          href={`/states/${stateCode.toLowerCase()}#legalaid-heading`}
                          className="font-semibold text-[var(--ink)] underline underline-offset-4"
                        >
                          {t("flag_get_help_link")}
                        </a>
                      </>
                    )}
                  </p>
                </div>
              )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
