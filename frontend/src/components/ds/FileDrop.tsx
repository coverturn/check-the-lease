import React, { useRef, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { cn } from "@/lib/utils";

export const MAX_LEASE_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt", ".png", ".jpg", ".jpeg"];

export function formatFileSize(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

export function validateLeaseFile(
  file: File,
  messages: { typeError: string; sizeError: string },
): string | null {
  const lower = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  const hasAllowedMime =
    file.type.includes("pdf") ||
    file.type.includes("wordprocessingml") ||
    file.type.startsWith("text/") ||
    file.type === "image/png" ||
    file.type === "image/jpeg";

  if (!hasAllowedExt && !hasAllowedMime) {
    return messages.typeError;
  }
  if (file.size > MAX_LEASE_FILE_BYTES) {
    return messages.sizeError;
  }
  return null;
}

export interface FileDropProps {
  id?: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
  error?: string | null;
  onErrorChange?: (error: string | null) => void;
  disabled?: boolean;
  label?: string;
  className?: string;
}

export function FileDrop({
  id = "lease-file-input",
  file,
  onFileChange,
  error: externalError,
  onErrorChange,
  disabled = false,
  label,
  className,
}: FileDropProps) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [internalError, setInternalError] = useState<string | null>(null);

  const error = externalError ?? internalError;
  const errorId = error ? `${id}-error` : undefined;
  const hintId = `${id}-hint`;

  const setError = (msg: string | null) => {
    setInternalError(msg);
    onErrorChange?.(msg);
  };

  const handleCandidate = (candidate: File | undefined) => {
    if (!candidate) return;
    const validationErr = validateLeaseFile(candidate, {
      typeError: t("filedrop_err_type"),
      sizeError: t("filedrop_err_size"),
    });
    if (validationErr) {
      setError(validationErr);
      onFileChange(null);
      return;
    }
    setError(null);
    onFileChange(candidate);
  };

  const openPicker = () => {
    if (!disabled) {
      inputRef.current?.click();
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragging(true);
    } else if (e.type === "dragleave") {
      setDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (disabled) return;
    handleCandidate(e.dataTransfer.files?.[0]);
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    onFileChange(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={id}
        className="font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]"
      >
        {label ?? t("filedrop_label")}
      </label>

      <input
        ref={inputRef}
        id={id}
        type="file"
        accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,application/pdf"
        disabled={disabled}
        onChange={(e) => handleCandidate(e.target.files?.[0])}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ")}
        className="sr-only"
      />

      {!file ? (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled || undefined}
          aria-label={t("filedrop_prompt")}
          aria-describedby={[hintId, errorId].filter(Boolean).join(" ")}
          onClick={openPicker}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openPicker();
            }
          }}
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          className={cn(
            "flex flex-col items-center justify-center text-center rounded-[var(--radius-md)] border-2 border-dashed px-5 py-6",
            "cursor-pointer transition-colors duration-150",
            dragging
              ? "border-[var(--action)] bg-[var(--tint-sage)]"
              : error
                ? "border-[var(--burgundy)] bg-[var(--tint-burgundy)]"
                : "border-[var(--ink)] bg-[var(--paper-2)] hover:bg-[var(--tint-sage)]",
            disabled && "opacity-50 cursor-not-allowed",
          )}
        >
          <svg
            width="36"
            height="36"
            viewBox="0 0 48 48"
            fill="none"
            aria-hidden="true"
            className="mb-2.5 text-[var(--action)]"
          >
            <path
              d="M14 8 H30 L36 14 V40 H14 Z"
              fill="var(--paper)"
              stroke="var(--ink)"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path d="M30 8 V14 H36" stroke="var(--ink)" strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M24 32 V20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            <path
              d="M19 25 L24 20 L29 25"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-sans text-[length:var(--text-body)] font-semibold text-[var(--ink)]">
            {dragging ? t("filedrop_drop_now") : t("filedrop_prompt")}
          </span>
          <span id={hintId} className="mt-1 font-sans text-[length:var(--text-small)] text-[var(--ink-2)]">
            {t("filedrop_hint")}
          </span>
        </div>
      ) : (
        <div
          className={cn(
            "flex items-center justify-between gap-3 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--tint-sage)] px-4 py-3 shadow-[var(--shadow-control)]",
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper)]"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path
                  d="M6 3H14L18 7V21H6V3Z"
                  stroke="var(--navy)"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path d="M14 3V7H18" stroke="var(--navy)" strokeWidth="2" strokeLinejoin="round" />
                <path d="M9 12H15M9 16H13" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="truncate font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
                {file.name}
              </div>
              <div id={hintId} className="font-mono text-[length:var(--text-label)] text-[var(--ink-2)]">
                {formatFileSize(file.size)}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={handleRemove}
            aria-label={t("filedrop_remove")}
            className="min-h-[44px] min-w-[44px] shrink-0 inline-flex items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--paper-2)] cursor-pointer disabled:opacity-50"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M4 4L12 12M12 4L4 12"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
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
