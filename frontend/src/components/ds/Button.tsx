import React from "react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "link" | "onDark" | "onDarkOutline";
export type ButtonSize = "md" | "lg";

interface SharedProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  className?: string;
  children: React.ReactNode;
}

export type ButtonProps =
  | (SharedProps &
      Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
        href?: undefined;
      })
  | (SharedProps &
      Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "children"> & {
        href: string;
        disabled?: boolean;
      });

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "ctl-pressable bg-[var(--forest)] text-[var(--paper)] border-2 border-[var(--ink)] shadow-[var(--shadow-control)] hover:bg-[var(--action)] rounded-[var(--radius-pill)] font-semibold",
  secondary:
    "ctl-pressable bg-[var(--paper)] text-[var(--ink)] border-2 border-[var(--ink)] shadow-[var(--shadow-control)] hover:bg-[var(--paper-2)] rounded-[var(--radius-pill)] font-semibold",
  onDark:
    "ctl-pressable bg-[var(--paper)] text-[var(--ink)] border-2 border-[var(--ink)] shadow-[var(--shadow-control)] hover:bg-[var(--paper-2)] rounded-[var(--radius-pill)] font-semibold",
  onDarkOutline:
    "ctl-pressable bg-transparent text-[var(--on-dark)] border-2 border-[var(--on-dark-border)] hover:border-[var(--paper)] hover:bg-[var(--on-dark-surface)] rounded-[var(--radius-pill)] font-semibold",
  link:
    "bg-transparent text-[var(--action)] underline underline-offset-4 decoration-2 hover:text-[var(--forest)] font-semibold rounded-[var(--radius-sm)] px-1 py-1",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-[44px] px-5 py-2.5 text-[length:var(--text-small)]",
  lg: "min-h-[48px] px-7 py-3 text-[length:var(--text-body)]",
};

export function Button(props: ButtonProps) {
  const {
    variant = "primary",
    size = "md",
    loading = false,
    className,
    children,
    ...rest
  } = props;

  const base = cn(
    "inline-flex items-center justify-center gap-2 font-sans tracking-[-0.01em] cursor-pointer no-underline select-none",
    "disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none",
    variant === "link" ? "min-h-[44px] text-[length:var(--text-small)]" : SIZE_CLASSES[size],
    VARIANT_CLASSES[variant],
    className,
  );

  const content = (
    <>
      {loading && (
        <span
          aria-hidden="true"
          className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      <span>{children}</span>
    </>
  );

  if ("href" in props && props.href !== undefined) {
    const { href, disabled, ...anchorRest } = rest as Omit<
      React.AnchorHTMLAttributes<HTMLAnchorElement>,
      "children"
    > & { href: string; disabled?: boolean };
    const isExternal = href.startsWith("http://") || href.startsWith("https://") || href.startsWith("mailto:");
    const isHash = href.startsWith("#") || href.includes("#");

    if (isExternal || isHash) {
      return (
        <a
          href={disabled ? undefined : href}
          aria-disabled={disabled || undefined}
          className={cn(base, disabled && "pointer-events-none opacity-50")}
          {...anchorRest}
        >
          {content}
        </a>
      );
    }

    return (
      <Link
        href={href}
        aria-disabled={disabled || undefined}
        className={cn(base, disabled && "pointer-events-none opacity-50")}
        {...anchorRest}
      >
        {content}
      </Link>
    );
  }

  const buttonRest = rest as Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children">;
  return (
    <button
      type={buttonRest.type ?? "button"}
      disabled={buttonRest.disabled || loading}
      aria-busy={loading || undefined}
      className={base}
      {...buttonRest}
    >
      {content}
    </button>
  );
}
