import { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { findRuleByCitation } from "@/lib/states";
import { cn } from "@/lib/utils";

export interface CitationChipProps {
  citation: string;
  stateCode?: string;
  ruleText?: string;
  onDark?: boolean;
  className?: string;
}

export function CitationChip({
  citation,
  stateCode,
  ruleText,
  onDark = false,
  className,
}: CitationChipProps) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const [open, setOpen] = useState(false);

  const matchedRule = ruleText ?? (stateCode ? findRuleByCitation(stateCode, citation)?.text : undefined);
  const needsSectionPrefix = !citation.includes("§");

  if (!matchedRule) {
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
    <div className={cn("inline-flex flex-col items-start gap-2", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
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
        <div
          className={cn(
            "w-full max-w-xl rounded-[var(--radius-sm)] border p-3 font-sans text-[length:var(--text-small)] leading-relaxed",
            onDark
              ? "border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] text-[var(--on-dark-2)]"
              : "border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)]",
          )}
        >
          <div className="ctl-label mb-1">{citation}</div>
          <p lang={lang === "es" ? "en" : undefined} className="m-0">{matchedRule}</p>
        </div>
      )}
    </div>
  );
}
