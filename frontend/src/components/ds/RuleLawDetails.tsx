import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { formatRuleDate, isSafeSourceUrl, type RuleQuote } from "@/lib/rule-display";
import { cn } from "@/lib/utils";

export interface RuleLawDetailsProps {
  /** Full rule text (close to the law, English) */
  fullRule?: string;
  /** Optional full rule text in Spanish */
  fullRuleEs?: string;
  /** Primary legal citation */
  citation?: string;
  /** 1 to 3 exact quotes from the law with optional section labels */
  quotes?: RuleQuote[];
  /** Official government or legislature link */
  sourceUrl?: string;
  /** Last checked date (ISO YYYY-MM-DD or display string) */
  lastChecked?: string;
  /** Review date when this rule changes (ISO YYYY-MM-DD) */
  reviewBy?: string;
  onDark?: boolean;
  className?: string;
}

/**
 * Second-level rule disclosure shared by StateRuleCard and FlagCard/CitationChip:
 * shows the full rule, then the law's own words as quotes with section labels,
 * plus the official source link, review date, and last-checked date.
 */
export function RuleLawDetails({
  fullRule,
  fullRuleEs,
  citation,
  quotes,
  sourceUrl,
  lastChecked,
  reviewBy,
  onDark = false,
  className,
}: RuleLawDetailsProps) {
  const { lang } = useLanguage();
  const t = useT(lang);

  const formattedCitation = citation
    ? citation.includes("§")
      ? citation
      : `§ ${citation}`
    : "";
  const formattedDate = formatRuleDate(lastChecked, lang);
  const formattedReviewBy = formatRuleDate(reviewBy, lang);
  const safeUrl = isSafeSourceUrl(sourceUrl) ? sourceUrl : undefined;
  const visibleQuotes = quotes?.filter((q) => q.text.trim().length > 0).slice(0, 3) ?? [];
  const displayedFullRule = lang === "es" && fullRuleEs ? fullRuleEs : fullRule;
  const isFullRuleEnglishFallback = lang === "es" && !fullRuleEs;

  return (
    <div
      data-testid="rule-law-details"
      className={cn(
        "flex flex-col gap-3 rounded-[var(--radius-sm)] border-2 p-3.5 font-sans text-[length:var(--text-small)] leading-relaxed",
        onDark
          ? "border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] text-[var(--on-dark)]"
          : "border-[var(--ink)] bg-[var(--paper-2)] text-[var(--ink)]",
        className,
      )}
    >
      {formattedCitation && (
        <div
          className={cn(
            "font-mono text-[length:var(--text-label)] font-semibold",
            onDark ? "text-[var(--sun)]" : "text-[var(--ink)]",
          )}
        >
          {formattedCitation}
        </div>
      )}

      {displayedFullRule && (
        <div>
          <div
            className={cn(
              "ctl-label mb-1",
              onDark ? "text-[var(--on-dark-2)]" : "text-[var(--ink-2)]",
            )}
          >
            {t("rule_full_heading")}
          </div>
          <p
            lang={isFullRuleEnglishFallback ? "en" : undefined}
            className={cn(
              "m-0",
              onDark ? "text-[var(--on-dark-2)]" : "text-[var(--ink)]",
            )}
          >
            {displayedFullRule}
          </p>
        </div>
      )}

      {visibleQuotes.length > 0 && (
        <div className="flex flex-col gap-2">
          <div
            className={cn(
              "ctl-label",
              onDark ? "text-[var(--on-dark-2)]" : "text-[var(--ink-2)]",
            )}
          >
            {t("rule_quotes_heading")}
          </div>
          {visibleQuotes.map((q, idx) => (
            <blockquote
              key={`${q.section ?? "q"}-${idx}`}
              lang={lang === "es" ? "en" : undefined}
              className={cn(
                "m-0 rounded-[var(--radius-sm)] border border-l-4 px-3 py-2",
                onDark
                  ? "border-[var(--on-dark-border)] border-l-[var(--sun)] bg-transparent text-[var(--on-dark-2)]"
                  : "border-[var(--border-quiet)] border-l-[var(--ink)] bg-[var(--paper)] text-[var(--ink)]",
              )}
            >
              {q.section && (
                <div
                  className={cn(
                    "mb-1 font-mono text-[length:var(--text-label)] font-semibold",
                    onDark ? "text-[var(--sun)]" : "text-[var(--navy)]",
                  )}
                >
                  {q.section}
                </div>
              )}
              <p className="ctl-quote m-0 italic">“{q.text}”</p>
            </blockquote>
          ))}
        </div>
      )}

      {formattedReviewBy && (
        <p
          className={cn(
            "ctl-small m-0",
            onDark ? "text-[var(--on-dark-2)]" : "text-[var(--ink-2)]",
          )}
        >
          {t("rule_changes_on").replace("{date}", formattedReviewBy)}
        </p>
      )}

      {(safeUrl || formattedDate) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-quiet)] pt-2">
          {safeUrl && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "inline-flex min-h-[44px] items-center gap-1 font-sans text-[length:var(--text-small)] font-semibold underline underline-offset-4",
                onDark ? "text-[var(--sun)]" : "text-[var(--action)]",
              )}
            >
              <span>{t("rule_official_link")}</span>
              <span aria-hidden="true">↗</span>
              <span className="sr-only">
                {lang === "es" ? " (se abre en una nueva pestaña)" : " (opens in a new tab)"}
              </span>
            </a>
          )}

          {formattedDate && (
            <span
              className={cn(
                "font-mono text-[length:var(--text-label)]",
                onDark ? "text-[var(--on-dark-2)]" : "text-[var(--ink-2)]",
              )}
            >
              {t("rule_last_checked")}: {formattedDate}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
