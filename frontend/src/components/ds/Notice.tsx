import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { cn } from "@/lib/utils";

export interface NoticeProps {
  compact?: boolean;
  onDark?: boolean;
  className?: string;
}

export function Notice({ compact = false, onDark = false, className }: NoticeProps) {
  const { lang } = useLanguage();
  const t = useT(lang);

  return (
    <aside
      role="note"
      aria-label={t("notice_title")}
      className={cn(
        "flex items-start gap-3 rounded-[var(--radius-sm)] border",
        compact ? "px-4 py-3" : "px-5 py-4",
        onDark
          ? "border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] text-[var(--on-dark-2)]"
          : "border-[var(--border-quiet)] bg-[var(--paper-2)] text-[var(--ink-2)]",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "font-display text-[length:var(--text-lead)] font-semibold leading-none mt-0.5 shrink-0",
          onDark ? "text-[var(--sun)]" : "text-[var(--burgundy)]",
        )}
      >
        §
      </span>
      <p className="m-0 font-sans text-[length:var(--text-small)] leading-relaxed">
        <strong className={onDark ? "text-[var(--on-dark)]" : "text-[var(--ink)]"}>
          {t("notice_title")}
        </strong>{" "}
        {t("notice_body")}
      </p>
    </aside>
  );
}
