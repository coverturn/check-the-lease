import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { Button } from "./Button";
import { Card } from "./Card";

export interface EmptyStateProps {
  title: string;
  body: string;
  headingLevel?: 1 | 2;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  secondaryHref?: string;
}

export function EmptyState({
  title,
  body,
  headingLevel = 2,
  actionLabel,
  actionHref,
  onAction,
  secondaryLabel,
  secondaryHref,
}: EmptyStateProps) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <Card padding="lg" className="mx-auto max-w-[var(--reading-width)] text-center">
      <Heading className="ctl-h2 m-0 mb-3 text-[var(--ink)]">{title}</Heading>
      <p className="ctl-body mx-auto mb-6 max-w-md text-[var(--ink-2)]">{body}</p>
      {(actionLabel || secondaryLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-3">
          {actionLabel && actionHref && (
            <Button href={actionHref} variant="primary">
              {actionLabel}
            </Button>
          )}
          {actionLabel && !actionHref && onAction && (
            <Button onClick={onAction} variant="primary">
              {actionLabel}
            </Button>
          )}
          {secondaryLabel && secondaryHref && (
            <Button href={secondaryHref} variant="secondary">
              {secondaryLabel}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export function ErrorState({ title, message, onRetry, onDismiss }: ErrorStateProps) {
  const { lang } = useLanguage();
  const t = useT(lang);

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="rounded-[var(--radius-md)] border-2 border-[var(--burgundy)] bg-[var(--tint-burgundy)] p-5 shadow-[var(--shadow-burgundy)]"
    >
      <h3 className="ctl-h3 m-0 mb-1.5 text-[var(--burgundy)]">
        {title ?? t("state_error_title")}
      </h3>
      <p className="ctl-small m-0 mb-4 text-[var(--ink)]">{message}</p>
      <div className="flex flex-wrap items-center gap-3">
        {onRetry && (
          <Button variant="primary" onClick={onRetry}>
            {t("state_retry")}
          </Button>
        )}
        {onDismiss && (
          <Button variant="secondary" onClick={onDismiss}>
            {t("action_dismiss")}
          </Button>
        )}
      </div>
    </div>
  );
}

export interface BusyStateProps {
  onRetry?: () => void;
  children?: React.ReactNode;
}

export function BusyState({ onRetry, children }: BusyStateProps) {
  const { lang } = useLanguage();
  const t = useT(lang);

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--tint-sun)] p-5 shadow-[var(--shadow-control)]"
    >
      <h3 className="ctl-h3 m-0 mb-1.5 text-[var(--ink)]">{t("state_busy_title")}</h3>
      <p className="ctl-small m-0 mb-4 text-[var(--ink)]">{children ?? t("state_busy_body")}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          {t("state_retry")}
        </Button>
      )}
    </div>
  );
}
