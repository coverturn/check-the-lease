import React, { useMemo, useState } from "react";
import { useLanguage, type Lang } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { askQuestion, ApiError, getApiMode, type AskResponse } from "@/lib/api";
import { getStateByCode, type StateRule } from "@/lib/states";
import { getRuleShortDisplay } from "@/lib/rule-loader";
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

interface GroundedSuggestion {
  prompt: string;
  rule: StateRule;
}

const TOPIC_MATCHERS: Array<{
  id: string;
  pattern: RegExp;
  label: (stateName: string, lang: Lang) => string;
}> = [
  {
    id: "deposit",
    pattern: /\b(deposit|security deposit)\b/i,
    label: (s, lang) =>
      lang === "es" ? `¿Cuál es la regla de depósito en ${s}?` : `What is the deposit rule in ${s}?`,
  },
  {
    id: "entry",
    pattern: /\b(enter|entry|access|inspect|visit)\b/i,
    label: (s, lang) =>
      lang === "es"
        ? `¿Cuánto aviso se pide antes de entrar en ${s}?`
        : `How much notice before entry in ${s}?`,
  },
  {
    id: "repairs",
    pattern: /\b(repair|habitab|heat|water|plumb|fix|maintain|mold|safe)\b/i,
    label: (s, lang) =>
      lang === "es" ? `¿Qué reglas hay para arreglos en ${s}?` : `What are the repair rules in ${s}?`,
  },
  {
    id: "lockout",
    pattern: /\b(lockout|lock out|locks|self-help|evict|utility shut|shut off|court order)\b/i,
    label: (s, lang) =>
      lang === "es"
        ? `¿Qué reglas hay sobre desalojos y cerraduras en ${s}?`
        : `What are the lockout rules in ${s}?`,
  },
  {
    id: "late_fee",
    pattern: /\b(late fee|grace period|rent increase|rent cap|rent control)\b/i,
    label: (s, lang) =>
      lang === "es"
        ? `¿Qué reglas hay sobre renta y pago tarde en ${s}?`
        : `What are the rent and late fee rules in ${s}?`,
  },
  {
    id: "retaliation",
    pattern: /\b(retaliat|terminate|month-to-month|notice to quit|end the lease)\b/i,
    label: (s, lang) =>
      lang === "es"
        ? `¿Cuánto aviso se pide para terminar un contrato en ${s}?`
        : `What notice ends a lease in ${s}?`,
  },
];

function buildStateSuggestions(stateCode: string, stateName: string, lang: Lang): GroundedSuggestion[] {
  const state = getStateByCode(stateCode);
  if (!state || state.rights.length === 0) return [];

  const chosen: GroundedSuggestion[] = [];
  const usedIds = new Set<string>();

  for (const topic of TOPIC_MATCHERS) {
    if (chosen.length >= 3) break;
    const match = state.rights.find((r) => {
      const key = r.id ?? r.text;
      if (usedIds.has(key)) return false;
      const haystack = `${r.text} ${r.plain?.en ?? ""}`;
      return topic.pattern.test(haystack);
    });
    if (match) {
      usedIds.add(match.id ?? match.text);
      chosen.push({ prompt: topic.label(stateName, lang), rule: match });
    }
  }

  for (const r of state.rights) {
    if (chosen.length >= 3) break;
    const key = r.id ?? r.text;
    if (usedIds.has(key)) continue;
    usedIds.add(key);
    const num = chosen.length + 1;
    chosen.push({
      prompt:
        lang === "es"
          ? `Regla clave #${num} en ${stateName}`
          : `Key renter rule #${num} in ${stateName}`,
      rule: r,
    });
  }

  return chosen;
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
  const isMock = getApiMode() === "mock";

  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<(AskResponse & { unconfirmed?: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const groundedSuggestions = useMemo(
    () => buildStateSuggestions(stateCode, stateName, lang),
    [stateCode, stateName, lang],
  );

  const customChips = suggestions && suggestions.length > 0 ? suggestions : null;

  const answerFromRule = (rule: StateRule) => {
    setError(null);
    setIsBusy(false);
    setLoading(false);
    const shortDisplay = getRuleShortDisplay(rule, lang);
    setResponse({
      answer: shortDisplay.text,
      citations: rule.citation
        ? [{ citation: rule.citation, ruleText: rule.full || rule.text }]
        : [],
      grounded: true,
      unconfirmed: !rule.checked,
    });
  };

  const submit = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    if (isMock) {
      const matched = groundedSuggestions.find((s) => s.prompt === trimmed);
      if (matched) {
        answerFromRule(matched.rule);
        return;
      }
      return;
    }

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
    if (isMock) return;
    void submit(question);
  };

  return (
    <Card padding="lg" shadow="none" className={className}>
      <h2 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">
        {heading ??
          (lang === "es"
            ? `Pregunta sobre las reglas de ${stateName}`
            : `Ask about ${stateName} renter rules`)}
      </h2>
      <p className="ctl-small m-0 mb-4 text-[var(--ink-2)]">{t("ask_helper")}</p>

      <div className="mb-4 flex flex-wrap gap-2">
        {customChips
          ? customChips.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => {
                  setQuestion(prompt);
                  void submit(prompt);
                }}
                className="ctl-pressable min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-3.5 py-2 text-left font-sans text-[length:var(--text-small)] font-medium text-[var(--ink)] shadow-[var(--shadow-control)] hover:bg-[var(--tint-sun)] cursor-pointer"
              >
                {prompt}
              </button>
            ))
          : groundedSuggestions.map((item) => (
              <button
                key={item.prompt}
                type="button"
                onClick={() => {
                  setQuestion(item.prompt);
                  if (isMock) {
                    answerFromRule(item.rule);
                  } else {
                    void submit(item.prompt);
                  }
                }}
                className="ctl-pressable min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-3.5 py-2 text-left font-sans text-[length:var(--text-small)] font-medium text-[var(--ink)] shadow-[var(--shadow-control)] hover:bg-[var(--tint-sun)] cursor-pointer"
              >
                {item.prompt}
              </button>
            ))}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field
          id={`ask-input-${stateCode}`}
          label={t("ask_label")}
          hint={isMock ? t("ask_mock_disabled") : undefined}
          className="flex-1"
          inputProps={{
            value: isMock ? "" : question,
            onChange: (e) => setQuestion(e.target.value),
            placeholder: isMock ? t("ask_mock_disabled") : t("ask_placeholder"),
            disabled: loading || isMock,
          }}
        />
        <Button
          type="submit"
          variant="secondary"
          loading={loading}
          disabled={isMock || !question.trim()}
        >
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
          {response.unconfirmed && (
            <p className="ctl-small m-0 mt-2 text-[var(--ink-2)]">{t("flag_status_unverified")}</p>
          )}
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
