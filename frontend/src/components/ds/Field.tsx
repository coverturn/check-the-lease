import React from "react";
import { cn } from "@/lib/utils";

export interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  multiline?: boolean;
  rows?: number;
  onDark?: boolean;
  className?: string;
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>;
  textareaProps?: React.TextareaHTMLAttributes<HTMLTextAreaElement>;
}

export function Field({
  id,
  label,
  hint,
  error,
  required,
  multiline = false,
  rows = 3,
  onDark = false,
  className,
  inputProps,
  textareaProps,
}: FieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const controlClasses = cn(
    "w-full rounded-[var(--radius-sm)] border-2 bg-[var(--paper)] px-3.5 py-2.5",
    "font-sans text-[length:var(--text-body)] text-[var(--ink)] placeholder:text-[var(--ink-2)]",
    "transition-colors duration-150",
    error ? "border-[var(--burgundy)]" : "border-[var(--ink)]",
    "disabled:opacity-50 disabled:cursor-not-allowed",
  );

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={id}
        className={cn(
          "font-sans text-[length:var(--text-small)] font-semibold",
          onDark ? "text-[var(--on-dark)]" : "text-[var(--ink)]",
        )}
      >
        {label}
        {required && (
          <span aria-hidden="true" className={cn("ml-1", onDark ? "text-[var(--sun)]" : "text-[var(--burgundy)]")}>
            *
          </span>
        )}
      </label>

      {hint && (
        <p
          id={hintId}
          className={cn(
            "m-0 font-sans text-[length:var(--text-small)]",
            onDark ? "text-[var(--on-dark-2)]" : "text-[var(--ink-2)]",
          )}
        >
          {hint}
        </p>
      )}

      {multiline ? (
        <textarea
          id={id}
          rows={rows}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          required={required}
          className={cn(controlClasses, "min-h-[96px] resize-y")}
          {...textareaProps}
        />
      ) : (
        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          required={required}
          className={cn(controlClasses, "min-h-[44px]")}
          {...inputProps}
        />
      )}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="m-0 font-sans text-[length:var(--text-small)] font-medium text-[var(--burgundy)]"
        >
          {error}
        </p>
      )}
    </div>
  );
}
