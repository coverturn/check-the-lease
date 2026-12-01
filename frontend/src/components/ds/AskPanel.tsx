import React, { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { askQuestion, ApiError, type AskResponse } from "@/lib/api";
import { Button } from "./Button";
import { Card } from "./Card";
import { CitationChip } from "./CitationChip";
import { Field } from "./Field";
import { BusyState, ErrorState } from "./StateFeedback";

export interface AskPanelProps {
  stateCode: string;
  stateName: string;
  scanId?: string;
  heading?: string;
  suggestions?: string[];
  className?: string;
}

export function AskPanel({
  stateCode,
  stateName,
  scanId,
  heading,
  suggestions,
  className,
}: AskPanelProps) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<AskResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const defaultSuggestions =
    lang === "es"
      ? [
          `¿Cuál es el límite del depósito en ${stateName}?`,
          `¿Cuánto aviso se pide antes de entrar en ${stateName}?`,
          `¿Qué reglas hay para arreglos en ${stateName}?`,
        ]
      : [
          `How much can a deposit be in ${stateName}?`,
          `When can a landlord come in in ${stateName}?`,
          `Who fixes what in ${stateName}?`,
        ];

  const chips = suggestions ?? defaultSuggestions;

  const submit = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setIsBusy(false);

    try {
      const res = await askQuestion({
        state: stateCode,
        question: trimmed,
        scanId,
        language: lang,
      });
      setResponse(res);
    } catch (err) {
      if (err instanceof ApiError && err.code === "busy") {
        setIsBusy(true);
      } else {
        setError(err instanceof ApiError && err.code === "network" ? t("err_network") : t("err_server"));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submit(question);
  };

  return (
    <Card padding="lg" className={className}>
      <h2 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">
        {heading ??
          (lang === "es"
            ? `Pregunta sobre las reglas de ${stateName}`
            : `Ask about ${stateName} renter rules`)}
      </h2>
      <p className="ctl-small m-0 mb-4 text-[var(--ink-2)]">{t("ask_helper")}</p>

      <div className="mb-4 flex flex-wrap gap-2">
        {chips.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => {
              setQuestion(prompt);
              void submit(prompt);
            }}
            className="min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-3.5 py-2 text-left font-sans text-[length:var(--text-small)] text-[var(--ink)] hover:bg-[var(--tint-sun)] cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field
          id={`ask-input-${stateCode}`}
          label={t("ask_label")}
          className="flex-1"
          inputProps={{
            value: question,
            onChange: (e) => setQuestion(e.target.value),
            placeholder: t("ask_placeholder"),
            disabled: loading,
          }}
        />
        <Button type="submit" variant="secondary" loading={loading} disabled={!question.trim()}>
          {loading ? t("ask_loading") : t("ask_submit")}
        </Button>
      </form>

      {isBusy && (
        <div className="mt-4">
          <BusyState onRetry={() => void submit(question)} />
        </div>
      )}

      {error && (
        <div className="mt-4">
          <ErrorState message={error} onRetry={() => void submit(question)} onDismiss={() => setError(null)} />
        </div>
      )}

      {response && (
        <div
          aria-live="polite"
          className="mt-5 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] p-4"
        >
          <p className="ctl-body m-0 text-[var(--ink)]">{response.answer}</p>
          {response.citations.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {response.citations.map((c) => (
                <CitationChip
                  key={c.citation}
                  citation={c.citation}
                  ruleText={c.ruleText}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
