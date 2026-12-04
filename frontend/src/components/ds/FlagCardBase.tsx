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
  /** Use the 6s CSS-only looping highlight on the Home hero preview. */
  animateHighlight?: boolean;
  /** @deprecated Kept optional for backwards-compatible callers; findings are always plain editorial layout. */
  cardStyle?: "card" | "hero";
  /** @deprecated Kept optional for backwards-compatible callers; findings carry no card shadow. */
  elevated?: boolean;
  headingLevel?: "h2" | "h3";
  className?: string;
}

const SEVERITY_LABEL_KEY: Record<Severity, "sev_high" | "sev_medium" | "sev_low"> = {
  high: "sev_high",
  medium: "sev_medium",
  low: "sev_low",
};

const SEVERITY_TEXT_CLASS: Record<Severity, string> = {
  high: "text-[var(--risk-high)]",
  medium: "text-[var(--risk-medium)]",
  low: "text-[var(--risk-low)]",
};

const SEVERITY_DOT_CLASS: Record<Severity, string> = {
  high: "bg-[var(--risk-high)]",
  medium: "bg-[var(--risk-medium)]",
  low: "bg-[var(--risk-low)]",
};

function renderHighlightedQuote(quote: string, highlight?: string, animateLoop = false) {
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
          animateLoop ? "ctl-hero-demo-highlight" : "ctl-highlight-sweep",
          "py-0.5 text-[var(--ink)]",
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
  animateHighlight = false,
  headingLevel = "h3",
  className,
}: FlagCardBaseProps) {
  const { lang } = useLanguage();
  const t = useT(lang);

  return (
    <article
      data-severity={severity}
      className={cn("ctl-print-break-avoid bg-transparent text-[var(--ink)]", className)}
    >
      {/* 1. Small line with coloured dot + risk word (and optional plain Sample label) */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-sans text-[length:var(--text-small)] leading-snug">
        <span
          data-testid="finding-status-label"
          className={cn("inline-flex items-center gap-2 font-semibold", SEVERITY_TEXT_CLASS[severity])}
        >
          <span
            aria-hidden="true"
            className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", SEVERITY_DOT_CLASS[severity])}
          />
          {t(SEVERITY_LABEL_KEY[severity])}
        </span>
        {exampleLabel && (
          <span
            data-testid="finding-sample-tag"
            className="font-sans text-[length:var(--text-small)] text-[var(--ink-2)]"
          >
            · {exampleLabel}
          </span>
        )}
      </div>

      {/* 2. Match line in grey */}
      {matchWords && (
        <p data-testid="finding-match-note" className="ctl-small m-0 mt-1 text-[var(--ink-2)]">
          {matchWords}
        </p>
      )}

      {/* 3. Headline in display serif (22px phone, 24px desktop) */}
      {headingLevel === "h2" ? (
        <h2 className="m-0 mt-2.5 font-display text-[22px] font-medium leading-[1.25] tracking-[-0.02em] text-[var(--ink)] sm:text-[24px]">
          {title}
        </h2>
      ) : (
        <h3 className="m-0 mt-2.5 font-display text-[22px] font-medium leading-[1.25] tracking-[-0.02em] text-[var(--ink)] sm:text-[24px]">
          {title}
        </h3>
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

      {/* 4. "Your lease says" and "The law says" side by side on desktop, stacked on phone, all plain on page background */}
      <div
        className={cn(
          "mt-6 grid grid-cols-1 gap-6",
          quote && "md:grid-cols-2 md:gap-10",
        )}
      >
        {quote && (
          <div data-testid="finding-lease-panel" className="min-w-0">
            <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-sans text-[13px] font-bold leading-snug text-[var(--ink)]">
                {t("flag_quote_heading")}
              </span>
              {location && (
                <span
                  data-testid="finding-location"
                  className="font-sans text-[13px] font-normal text-[var(--ink-2)]"
                >
                  · {location}
                </span>
              )}
            </div>
            <blockquote
              lang={quoteLang}
              className="m-0 border-l-2 border-[var(--ink)] pl-3.5 font-serif text-[length:var(--text-body)] italic leading-relaxed text-[var(--ink)]"
            >
              “{renderHighlightedQuote(quote, matchedPhrase, animateHighlight)}”
            </blockquote>
          </div>
        )}

        <div data-testid="finding-law-panel" className="min-w-0">
          <div className="mb-2 font-sans text-[13px] font-bold leading-snug text-[var(--ink)]">
            {t("flag_law_heading")}
          </div>
          {shortRuleText && (
            <p lang={shortRuleLang} className="ctl-body m-0 text-[var(--ink)]">
              {shortRuleText}
            </p>
          )}
          {citationSlot && <div className="mt-1.5">{citationSlot}</div>}
        </div>
      </div>

      {/* 5. "Could cost:" as one bold-label line, ONLY when present */}
      {cost && (
        <p data-testid="finding-cost" className="ctl-body m-0 mt-5 text-[var(--ink)]">
          <strong className="font-semibold text-[var(--ink)]">{t("flag_cost_heading")}</strong>{" "}
          {cost}
        </p>
      )}

      {/* 6. "What to do" label, question, and "Find free legal help" link: all plain text on page background */}
      {(whatYouCanDo || (showLegalHelpLink && stateCode)) && (
        <div data-testid="finding-what-to-do" className="mt-5">
          <div className="mb-1 font-sans text-[13px] font-bold leading-snug text-[var(--ink)]">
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
