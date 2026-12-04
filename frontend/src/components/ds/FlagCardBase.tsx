import type React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import type { Severity } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface FlagCardBaseProps {
  severity: Severity;
  title: string;
  whatYouCanDo?: string;
  shortRuleText?: string;
  shortRuleLang?: string;
  quote?: string;
  quoteLang?: string;
  matchedPhrase?: string;
  location?: string;
  cost?: string;
  stateCode?: string;
  matchWords?: string | null;
  verificationLine?: string | null;
  provisionalNote?: string | null;
  reviewDateLine?: string | null;
  citationSlot?: React.ReactNode;
  showLegalHelpLink?: boolean;
  exampleLabel?: string;
  cardStyle?: "card" | "hero";
  elevated?: boolean;
  headingLevel?: "h2" | "h3";
  className?: string;
}

const SEVERITY_LABEL_KEY: Record<Severity, "sev_high" | "sev_medium" | "sev_low"> = {
  high: "sev_high",
  medium: "sev_medium",
  low: "sev_low",
};

const SEVERITY_EDGE_CLASS: Record<Severity, string> = {
  high: "border-l-[var(--burgundy)]",
  medium: "border-l-[var(--clay)]",
  low: "border-l-[var(--slate)]",
};

const SEVERITY_TAG_CLASS: Record<Severity, string> = {
  high: "border-[var(--burgundy)] bg-[var(--burgundy)] text-[var(--paper)]",
  medium: "border-[var(--clay)] bg-[var(--clay)] text-[var(--ink)]",
  low: "border-[var(--slate)] bg-[var(--slate)] text-[var(--paper)]",
};

function renderHighlightedQuote(quote: string, highlight?: string) {
  if (!highlight) return quote;
  const idx = quote.toLowerCase().indexOf(highlight.toLowerCase());
  if (idx === -1) return quote;
  const before = quote.slice(0, idx);
  const match = quote.slice(idx, idx + highlight.length);
  const after = quote.slice(idx + highlight.length);
  const endsBeforePunctuation = /^[.,;:!?)”’"']/.test(after);
  const startsAfterPunctuation = /[([“‘"']$/.test(before);
  return (
    <>
      {before}
      <mark
        className={cn(
          "ctl-highlight-sweep py-0.5 text-[var(--ink)]",
          startsAfterPunctuation ? "pl-0" : "pl-0.5",
          endsBeforePunctuation ? "pr-0" : "pr-0.5",
        )}
      >
        {match}
      </mark>
      {after}
    </>
  );
}

export function FlagCardBase({
  severity,
  title,
  whatYouCanDo,
  shortRuleText,
  shortRuleLang,
  quote,
  quoteLang,
  matchedPhrase,
  location,
  cost,
  stateCode,
  matchWords,
  verificationLine,
  provisionalNote,
  reviewDateLine,
  citationSlot,
  showLegalHelpLink = false,
  exampleLabel,
  cardStyle = "card",
  elevated = false,
  headingLevel = "h3",
  className,
}: FlagCardBaseProps) {
  const { lang } = useLanguage();
  const t = useT(lang);

  return (
    <article
      data-severity={severity}
      className={cn(
        "ctl-print-break-avoid",
        cardStyle === "card"
          ? cn(
              "rounded-[var(--radius-md)] border-2 border-[var(--ink)] border-l-[6px] bg-white p-5 text-[var(--ink)] sm:p-6",
              SEVERITY_EDGE_CLASS[severity],
              elevated && "shadow-[var(--shadow-card)]",
            )
          : "bg-transparent p-0 text-[var(--ink)]",
        className,
      )}
    >
      {/* Top status row: one filled severity tag per finding + optional small Sample tag */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span
          data-testid="finding-status-label"
          className={cn(
            "inline-flex items-center rounded-[var(--radius-sm)] border px-2.5 py-0.5 font-sans text-[length:var(--text-small)] font-semibold leading-snug",
            SEVERITY_TAG_CLASS[severity],
          )}
        >
          {t(SEVERITY_LABEL_KEY[severity])}
        </span>
        {exampleLabel && (
          <span
            data-testid="finding-sample-tag"
            className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--ink)] bg-[var(--paper-2)] px-2 py-0.5 font-mono text-[length:var(--text-label)] font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--ink)]"
          >
            {exampleLabel}
          </span>
        )}
      </div>

      {/* Part 1: Plain headline + small match label once under the headline */}
      {headingLevel === "h2" ? (
        <h2 className="ctl-h3 m-0 text-[var(--ink)]">{title}</h2>
      ) : (
        <h3 className="ctl-h3 m-0 text-[var(--ink)]">{title}</h3>
      )}

      {matchWords && (
        <p data-testid="finding-match-note" className="ctl-small m-0 mt-1.5 text-[var(--ink-2)]">
          {matchWords}
        </p>
      )}

      {verificationLine && (
        <p data-testid="flag-verification-line" className="ctl-small m-0 mt-2 text-[var(--ink-2)]">
          {verificationLine}
        </p>
      )}

      {!verificationLine && provisionalNote && (
        <p data-testid="flag-provisional-note" className="ctl-small m-0 mt-2 text-[var(--ink-2)]">
          {provisionalNote}
        </p>
      )}

      {reviewDateLine && (
        <p data-testid="flag-review-date" className="ctl-small m-0 mt-1 text-[var(--ink-2)]">
          {reviewDateLine}
        </p>
      )}

      {/* Part 2: "Your lease says" (pale yellow) next to "The law says" (pale blue) */}
      <div
        className={cn(
          "mt-4 grid grid-cols-1 gap-3.5",
          quote && "md:grid-cols-2 md:gap-4",
        )}
      >
        {quote && (
          <div
            data-testid="finding-lease-panel"
            className="min-w-0 rounded-[var(--radius-sm)] border border-[var(--ink)]/15 bg-[var(--tint-sun)] p-4"
          >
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
              className="m-0 border-l-2 border-[var(--ink)] pl-3 font-serif text-[length:var(--text-body)] italic leading-relaxed text-[var(--ink)]"
            >
              “{renderHighlightedQuote(quote, matchedPhrase)}”
            </blockquote>
          </div>
        )}

        <div
          data-testid="finding-law-panel"
          className="min-w-0 rounded-[var(--radius-sm)] border border-[var(--border-law)] bg-[var(--tint-law)] p-4"
        >
          <div className="mb-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
            {t("flag_law_heading")}
          </div>
          {shortRuleText && (
            <p lang={shortRuleLang} className="ctl-body m-0 text-[var(--ink)]">
              {shortRuleText}
            </p>
          )}
          {citationSlot && <div className="mt-2">{citationSlot}</div>}
        </div>
      </div>

      {/* Part 3: "What it could cost" (rendered ONLY when present) */}
      {cost && (
        <div
          data-testid="finding-cost"
          className="mt-4 rounded-[var(--radius-sm)] border border-[var(--border-quiet)] bg-[var(--paper)] px-4 py-3"
        >
          <div className="mb-1 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
            {t("flag_cost_heading")}
          </div>
          <p className="ctl-body m-0 text-[var(--ink)]">{cost}</p>
        </div>
      )}

      {/* Part 4: "What to do" set apart clearly as the action (+ at most one "Find free legal help" link) */}
      {(whatYouCanDo || (showLegalHelpLink && stateCode)) && (
        <div
          data-testid="finding-what-to-do"
          className="mt-4 rounded-[var(--radius-sm)] border border-[var(--forest)]/25 border-l-4 border-l-[var(--forest)] bg-[var(--tint-sage)] px-4 py-3.5"
        >
          <div className="mb-1 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
            {t("flag_what_to_do_heading")}
          </div>
          {whatYouCanDo && <p className="ctl-body m-0 text-[var(--ink)]">{whatYouCanDo}</p>}
          {showLegalHelpLink && stateCode && (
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
