import { cn } from "@/lib/utils";

export interface QuoteBlockProps {
  quote: string;
  highlight?: string;
  label?: string;
  quoteLang?: string;
  tone?: "paper" | "dark";
  className?: string;
}

export function QuoteBlock({
  quote,
  highlight,
  label,
  quoteLang,
  tone = "paper",
  className,
}: QuoteBlockProps) {
  const renderHighlighted = () => {
    if (!highlight) return quote;
    const idx = quote.toLowerCase().indexOf(highlight.toLowerCase());
    if (idx === -1) return quote;
    const before = quote.slice(0, idx);
    const match = quote.slice(idx, idx + highlight.length);
    const after = quote.slice(idx + highlight.length);
    return (
      <>
        {before}
        <mark className="ctl-highlight-sweep px-1 py-0.5 text-[var(--ink)]">
          {match}
        </mark>
        {after}
      </>
    );
  };

  return (
    <figure
      className={cn(
        "m-0 rounded-[var(--radius-sm)] border-2 p-4",
        tone === "dark"
          ? "border-[var(--ink)] bg-[var(--surface-dark)] text-[var(--on-dark)] shadow-[var(--shadow-card)]"
          : "border-[var(--border-quiet)] border-l-4 border-l-[var(--ink)] bg-[var(--paper-2)] text-[var(--ink)]",
        className,
      )}
    >
      {label && (
        <figcaption
          className={cn(
            "ctl-label mb-2",
            tone === "dark" ? "text-[var(--on-dark-2)]" : "text-[var(--ink-2)]",
          )}
        >
          {label}
        </figcaption>
      )}
      <blockquote lang={quoteLang} className="ctl-quote m-0 italic">
        “{renderHighlighted()}”
      </blockquote>
    </figure>
  );
}
