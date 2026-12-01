import { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import type { Confidence, Severity, VerificationStatus } from "@/lib/api";
import { QuoteBlock } from "./QuoteBlock";
import { CitationChip } from "./CitationChip";
import { findRuleById } from "@/lib/states";
import { cn } from "@/lib/utils";

export interface FlagCardProps {
  severity: Severity;
  title: string;
  explanation: string;
  quote?: string;
  matchedPhrase?: string;
  citation?: string;
  /** The rule this flag rests on. Used to show that rule's own text, not another rule that shares the statute. */
  ruleId?: string;
  stateCode?: string;
  confidence?: Confidence;
  verificationStatus?: VerificationStatus;
  escalated?: boolean;
  defaultOpen?: boolean;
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
  explanation,
  quote,
  matchedPhrase,
  citation,
  ruleId,
  stateCode,
  confidence,
  verificationStatus,
  escalated = false,
  defaultOpen = false,
  className,
}: FlagCardProps) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const meta = SEVERITY_META[severity];

  const [detailsOpen, setDetailsOpen] = useState(defaultOpen);
  const [sureOpen, setSureOpen] = useState(false);

  const sureWord =
    confidence === "high"
      ? t("sure_high")
      : confidence === "medium"
        ? t("sure_medium")
        : confidence === "low"
          ? t("sure_low")
          : null;

  const sureTip =
    confidence === "high"
      ? t("sure_high_tip")
      : confidence === "medium"
        ? t("sure_medium_tip")
        : confidence === "low"
          ? t("sure_low_tip")
          : null;

  const hasDetails = Boolean(quote || citation || explanation);

  return (
    <article
      className={cn(
        "ctl-print-break-avoid rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-5 sm:p-6 shadow-[var(--shadow-card)]",
        meta.topBarClass,
        className,
      )}
    >
      {/* Top row: severity word + icon, and "How sure we are" tap control */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border-2 px-3 py-1 font-mono text-[length:var(--text-label)] font-semibold uppercase tracking-[var(--tracking-label)]",
            meta.badgeClasses,
          )}
        >
          <SeverityIcon severity={severity} />
          <span>{t(meta.labelKey)}</span>
        </span>

        {sureWord && sureTip && (
          <button
            type="button"
            onClick={() => setSureOpen((v) => !v)}
            aria-expanded={sureOpen}
            className="min-h-[44px] inline-flex items-center gap-1.5 bg-transparent border-0 px-2 font-mono text-[length:var(--text-label)] uppercase tracking-[var(--tracking-label)] text-[var(--ink-2)] underline underline-offset-4 cursor-pointer"
          >
            <span>
              {t("sure_label")}: {sureWord}
            </span>
          </button>
        )}
      </div>

      {sureOpen && sureTip && (
        <p className="ctl-small m-0 mb-3 rounded-[var(--radius-sm)] bg-[var(--paper-2)] px-3.5 py-2.5 text-[var(--ink)]">
          {sureTip}
        </p>
      )}

      {/* Plain-word title first */}
      <h3 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{title}</h3>

      {/* Rule verification status line (always visible for unverified/superseded; quiet line for verified/corrected) */}
      {verificationStatus && (
        <p className="ctl-small m-0 mb-3 text-[var(--ink-2)]">
          {verificationStatus === "unverified"
            ? t("flag_status_unverified")
            : verificationStatus === "corrected"
              ? t("flag_status_corrected")
              : verificationStatus === "superseded"
                ? t("flag_status_superseded")
                : t("flag_status_verified")}
        </p>
      )}

      {/* Tap to reveal quote, explanation, and law */}
      {hasDetails && (
        <div>
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            aria-expanded={detailsOpen}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-4 py-2 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] hover:bg-[var(--tint-sun)] cursor-pointer ctl-no-print"
          >
            <span>{detailsOpen ? t("flag_hide_why") : t("flag_show_why")}</span>
            <span aria-hidden="true">{detailsOpen ? "−" : "+"}</span>
          </button>

          {detailsOpen && (
            <div className="mt-4 flex flex-col gap-4">
              <div className={cn("grid gap-4", quote ? "md:grid-cols-2" : "grid-cols-1")}>
                {quote && (
                  <QuoteBlock
                    quote={quote}
                    highlight={matchedPhrase}
                    label={t("flag_quote_heading")}
                  />
                )}

                <div className="flex flex-col justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-quiet)] bg-[var(--paper-2)] p-4">
                  <div>
                    <div className="ctl-label mb-1.5 text-[var(--ink-2)]">{t("flag_law_heading")}</div>
                    <p className="ctl-body m-0 text-[var(--ink)]">{explanation}</p>
                  </div>

                  {citation && (
                    <div className="pt-1">
                      <CitationChip
                        citation={citation}
                        stateCode={stateCode}
                        ruleText={findRuleById(ruleId)?.text}
                      />
                    </div>
                  )}
                </div>
              </div>

              {escalated && (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border-2 border-[var(--burgundy)] bg-[var(--tint-burgundy)] px-4 py-3 text-[var(--ink)]"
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
    </article>
  );
}
