import React, { useRef, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { track, type UploadFailureReason } from "@/lib/analytics";
import { cn } from "@/lib/utils";

export const MAX_LEASE_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt"];

export function formatFileSize(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

export function validateLeaseFileWithReason(
  file: File,
  messages: { typeError: string; sizeError: string },
): { error: string; reason: UploadFailureReason } | null {
  const lower = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  const hasAllowedMime =
    file.type.includes("pdf") ||
    file.type.includes("wordprocessingml") ||
    file.type.startsWith("text/");

  if (!hasAllowedExt && !hasAllowedMime) {
    return { error: messages.typeError, reason: "invalid_type" };
  }
  if (file.size > MAX_LEASE_FILE_BYTES) {
    return { error: messages.sizeError, reason: "file_too_large" };
  }
  return null;
}

export function validateLeaseFile(
  file: File,
  messages: { typeError: string; sizeError: string },
): string | null {
  return validateLeaseFileWithReason(file, messages)?.error ?? null;
}

export interface FileDropProps {
  id?: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
  error?: string | null;
  onErrorChange?: (error: string | null) => void;
  disabled?: boolean;
  label?: string;
  hideLabel?: boolean;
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
  hideLabel = false,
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
    const validation = validateLeaseFileWithReason(candidate, {
      typeError: t("filedrop_err_type"),
      sizeError: t("filedrop_err_size"),
    });
    if (validation) {
      setError(validation.error);
      onFileChange(null);
      track("upload_failed", { reason_code: validation.reason, language: lang });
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
    <div className={cn("flex flex-col gap-2", className)}>
      {!hideLabel && (
        <label
          htmlFor={id}
          className="font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]"
        >
          {label ?? t("filedrop_label")}
        </label>
      )}

      <input
        ref={inputRef}
        id={id}
        type="file"
        accept=".pdf,.docx,.txt,application/pdf"
        disabled={disabled}
        aria-label={hideLabel ? (label ?? t("filedrop_label")) : undefined}
        onChange={(e) => handleCandidate(e.target.files?.[0])}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ")}
        className="sr-only"
      />

      {!file ? (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled || undefined}
          aria-describedby={errorId}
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
            "flex min-h-[176px] flex-col items-center justify-center text-center rounded-[var(--radius-md)] border-2 border-dashed px-5 py-7",
            "cursor-pointer transition-colors duration-150 shadow-[var(--shadow-control)]",
            dragging
              ? "border-[var(--action)] bg-[var(--tint-sun)]"
              : error
                ? "border-[var(--burgundy)] bg-[var(--tint-burgundy)]"
                : "border-[var(--ink)] bg-[var(--paper)] hover:bg-[var(--paper-2)]",
            disabled && "opacity-50 cursor-not-allowed",
          )}
        >
          <svg
            width="44"
            height="44"
            viewBox="0 0 48 48"
            fill="none"
            aria-hidden="true"
            className="mb-3 text-[var(--action)]"
          >
            <path
              d="M14 8 H30 L36 14 V40 H14 Z"
              fill="var(--sun)"
              stroke="var(--ink)"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path d="M30 8 V14 H36" stroke="var(--ink)" strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M24 32 V20" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
            <path
              d="M19 25 L24 20 L29 25"
              stroke="var(--ink)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-sans text-[length:var(--text-body)] font-semibold text-[var(--ink)]">
            {dragging ? t("filedrop_drop_now") : t("filedrop_prompt")}
          </span>
          <span
            id={hintId}
            className="mt-1.5 font-sans text-[length:var(--text-small)] text-[var(--ink-2)]"
          >
            {t("filedrop_hint")}
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] px-4 py-4 shadow-[var(--shadow-control)]">
          <div className="flex items-center gap-3 min-w-0">
            <div
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--sun)]"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path
                  d="M6 3H14L18 7V21H6V3Z"
                  stroke="var(--ink)"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path d="M14 3V7H18" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
                <path d="M9 12H15M9 16H13" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="truncate font-sans text-[length:var(--text-body)] font-semibold text-[var(--ink)]">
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
            className="min-h-[44px] min-w-[44px] shrink-0 inline-flex items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] text-[var(--ink)] hover:bg-[var(--tint-burgundy)] cursor-pointer disabled:opacity-50"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M4 4L12 12M12 4L4 12"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      )}

      {error && (
        <div
          id={errorId}
          role="alert"
          className="flex items-start gap-2 rounded-[var(--radius-sm)] border-2 border-[var(--burgundy)] bg-[var(--tint-burgundy)] px-3.5 py-2.5 text-[var(--burgundy)]"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="mt-0.5 shrink-0"
          >
            <path
              d="M8 2L14.5 13.5H1.5L8 2Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path d="M8 6.5V9.5M8 11.5V12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <span className="font-sans text-[length:var(--text-small)] font-semibold text-[var(--burgundy)]">
            {error}
          </span>
        </div>
      )}
    </div>
  );
}
