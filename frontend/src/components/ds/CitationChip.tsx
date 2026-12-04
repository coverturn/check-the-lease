import { useId, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import type { RuleQuote } from "@/lib/rule-display";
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

  const hasDetails = Boolean(
    ruleText || (quotes && quotes.length > 0) || sourceUrl,
  );
  const needsSectionPrefix = !citation.includes("§");
  const fallbackStateHref = stateCode ? `/states/${stateCode.toLowerCase()}` : null;

  if (!hasDetails) {
    if (fallbackStateHref) {
      return (
        <a
          href={fallbackStateHref}
          className={cn(
            "inline-flex min-h-[44px] items-center gap-1.5 font-sans text-[length:var(--text-small)] font-semibold underline underline-offset-4",
            onDark ? "text-[var(--on-dark)]" : "text-[var(--action)]",
            className,
          )}
        >
          {needsSectionPrefix && <span aria-hidden="true">§</span>}
          <span>{citation}</span>
        </a>
      );
    }
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 font-mono text-[length:var(--text-small)] font-medium",
          onDark ? "text-[var(--on-dark-2)]" : "text-[var(--ink-2)]",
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
          "min-h-[44px] inline-flex items-center gap-1.5 bg-transparent border-0 p-0 font-sans text-[length:var(--text-small)] font-semibold underline underline-offset-4 cursor-pointer",
          onDark ? "text-[var(--on-dark)] hover:text-[var(--sun)]" : "text-[var(--action)] hover:text-[var(--ink)]",
        )}
      >
        {needsSectionPrefix && <span aria-hidden="true">§</span>}
        <span>{citation}</span>
        <span className="font-normal text-[var(--ink-2)]">
          ({open ? t("citation_hide_rule") : t("citation_view_rule")})
        </span>
      </button>

      {open && (
        <div id={detailsId} className="w-full">
          <RuleLawDetails
            fullRule={ruleText}
            fullRuleEs={ruleTextEs}
            citation={citation}
            quotes={quotes}
            sourceUrl={sourceUrl}
            lastChecked={lastChecked}
            reviewBy={reviewBy}
            onDark={onDark}
            className="w-full"
          />
        </div>
      )}
    </div>
  );
}
