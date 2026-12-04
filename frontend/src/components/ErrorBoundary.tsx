import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { Button } from "@/components/ds/Button";
import { Card } from "@/components/ds/Card";

interface ErrorBoundaryInnerProps {
  children: React.ReactNode;
  title: string;
  body: string;
  retryLabel: string;
  homeLabel: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundaryInner extends React.Component<ErrorBoundaryInnerProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: unknown): void {
    // Intentionally omit raw error/component stack from analytics or storage
  }

  handleRetry = () => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--paper)] px-4 py-16 text-[var(--ink)]">
        <main id="main" role="main" className="w-full max-w-lg">
          <Card padding="lg" className="text-center">
            <div role="alert" aria-live="assertive">
              <h1 className="ctl-h2 m-0 mb-3 text-[var(--ink)]">{this.props.title}</h1>
              <p className="ctl-body mx-auto m-0 mb-6 max-w-md text-[var(--ink-2)]">
                {this.props.body}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button variant="primary" onClick={this.handleRetry}>
                {this.props.retryLabel}
              </Button>
              <Button variant="secondary" href="/">
                {this.props.homeLabel}
              </Button>
            </div>
          </Card>
        </main>
      </div>
    );
  }
}

export function ErrorBoundary({
  children,
  onReset,
}: {
  children: React.ReactNode;
  onReset?: () => void;
}) {
  const { lang } = useLanguage();
  const t = useT(lang);

  return (
    <ErrorBoundaryInner
      title={t("state_error_title")}
      body={t("error_boundary_body")}
      retryLabel={t("state_retry")}
      homeLabel={t("not_found_back_home")}
      onReset={onReset}
    >
      {children}
    </ErrorBoundaryInner>
  );
}
