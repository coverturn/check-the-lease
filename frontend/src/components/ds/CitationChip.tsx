import { useId, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { findRuleByCitation, type RuleQuote } from "@/lib/states";
import { RuleLawDetails } from "./RuleLawDetails";
import { cn } from "@/lib/utils";

export interface CitationChipProps {
  citation: string;
  stateCode?: string;
  ruleText?: string;
  ruleTextEs?: string;
  quotes?: RuleQuote[];
  sourceUrl?: string;
  lastChecked?: string;
  reviewBy?: string;
  onDark?: boolean;
  className?: string;
}

export function CitationChip({
  citation,
  stateCode,
  ruleText,
  ruleTextEs,
  quotes,
  sourceUrl,
  lastChecked,
  reviewBy,
  onDark = false,
  className,
}: CitationChipProps) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const [open, setOpen] = useState(false);
  const detailsId = useId();

  const fallbackRule = stateCode ? findRuleByCitation(stateCode, citation) : null;
  const matchedFull = ruleText ?? fallbackRule?.full ?? fallbackRule?.text;
  const matchedFullEs = ruleTextEs ?? fallbackRule?.fullEs;
  const matchedQuotes = quotes ?? fallbackRule?.quotes;
  const matchedSourceUrl = sourceUrl ?? fallbackRule?.sourceUrl;
  const matchedLastChecked = lastChecked ?? fallbackRule?.lastChecked;
  const matchedReviewBy = reviewBy ?? fallbackRule?.reviewBy;
  const hasDetails = Boolean(
    matchedFull || (matchedQuotes && matchedQuotes.length > 0) || matchedSourceUrl,
  );
  const needsSectionPrefix = !citation.includes("§");

  if (!hasDetails) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1 font-mono text-[length:var(--text-label)] font-medium",
          onDark
            ? "border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] text-[var(--on-dark)]"
            : "border-[var(--ink)] bg-[var(--tint-navy)] text-[var(--navy)]",
          className,
        )}
      >
        {needsSectionPrefix && <span aria-hidden="true">§</span>}
        <span>{citation}</span>
      </span>
    );
  }

  return (
    <div className={cn("inline-flex w-full flex-col items-start gap-2", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={detailsId}
        className={cn(
          "min-h-[44px] inline-flex items-center gap-2 rounded-[var(--radius-sm)] border-2 px-3 py-1.5 font-mono text-[length:var(--text-label)] font-medium cursor-pointer transition-colors duration-150",
          onDark
            ? "border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] text-[var(--on-dark)] hover:border-[var(--sun)]"
            : "border-[var(--ink)] bg-[var(--tint-navy)] text-[var(--navy)] hover:bg-[var(--paper-2)]",
        )}
      >
        {needsSectionPrefix && <span aria-hidden="true">§</span>}
        <span>{citation}</span>
        <span className="sr-only">{open ? t("citation_hide_rule") : t("citation_view_rule")}</span>
        <span aria-hidden="true" className="ml-1">
          {open ? "−" : "+"}
        </span>
      </button>

      {open && (
        <div id={detailsId} className="w-full max-w-xl">
          <RuleLawDetails
            fullRule={matchedFull}
            fullRuleEs={matchedFullEs}
            citation={citation}
            quotes={matchedQuotes}
            sourceUrl={matchedSourceUrl}
            lastChecked={matchedLastChecked}
            reviewBy={matchedReviewBy}
            onDark={onDark}
            className="w-full"
          />
        </div>
      )}
    </div>
  );
}
