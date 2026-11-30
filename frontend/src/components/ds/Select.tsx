import React from "react";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectGroup {
  label: string;
  options: SelectOption[];
}

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  id: string;
  label: string;
  placeholder?: string;
  options?: SelectOption[];
  groups?: SelectGroup[];
  hint?: string;
  error?: string | null;
  containerClassName?: string;
}

export function Select({
  id,
  label,
  placeholder,
  options,
  groups,
  hint,
  error,
  required,
  containerClassName,
  className,
  ...rest
}: SelectProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", containerClassName)}>
      <label
        htmlFor={id}
        className="font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]"
      >
        {label}
        {required && (
          <span aria-hidden="true" className="ml-1 text-[var(--burgundy)]">
            *
          </span>
        )}
      </label>

      {hint && (
        <p id={hintId} className="m-0 font-sans text-[length:var(--text-small)] text-[var(--ink-2)]">
          {hint}
        </p>
      )}

      <div className="relative">
        <select
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          required={required}
          className={cn(
            "w-full min-h-[46px] rounded-[var(--radius-sm)] border-2 bg-[var(--paper)] px-3.5 py-2.5",
            "font-sans text-[length:var(--text-body)] text-[var(--ink)] cursor-pointer",
            "shadow-[var(--shadow-control)] transition-colors duration-150",
            error ? "border-[var(--burgundy)]" : "border-[var(--ink)]",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            className,
          )}
          {...rest}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options?.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
          {groups?.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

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
