import { useState, useEffect } from "react";
import { useLanguage, type Lang } from "@/contexts/LanguageContext";
import type { PipelineStepId, PipelineStepState } from "@/lib/api";
import { cn } from "@/lib/utils";

const STEP_COPY: Record<
  PipelineStepId,
  { label: Record<Lang, string>; desc: Record<Lang, string> }
> = {
  ingest: {
    label: { en: "Read file", es: "Leer archivo" },
    desc: { en: "Pull out the text safely.", es: "Sacar el texto de forma segura." },
  },
  plan: {
    label: { en: "Check state", es: "Ver estado" },
    desc: {
      en: "Make sure this is a lease and check the state.",
      es: "Confirmar el contrato y el estado.",
    },
  },
  extract: {
    label: { en: "Find parts", es: "Buscar partes" },
    desc: {
      en: "Pull key dates, fees, and rules with exact quotes.",
      es: "Sacar rentas, cargos y citas exactas.",
    },
  },
  analyse: {
    label: { en: "Match rules", es: "Comparar reglas" },
    desc: {
      en: "Compare each part to your state's rules.",
      es: "Comparar con las reglas de tu estado.",
    },
  },
  self_check: {
    label: { en: "Double-check", es: "Revisar dos veces" },
    desc: {
      en: "Check every quote and law in code.",
      es: "Confirmar cada cita y ley en código.",
    },
  },
  score: {
    label: { en: "Rank risk", es: "Medir riesgo" },
    desc: {
      en: "Mark each item high, medium, or low.",
      es: "Marcar riesgo alto, medio o bajo.",
    },
  },
  escalate: {
    label: { en: "Flag for help", es: "Pedir ayuda" },
    desc: {
      en: "Mark big issues for a lawyer or legal aid.",
      es: "Marcar temas graves para ayuda legal.",
    },
  },
  output: {
    label: { en: "Write report", es: "Crear reporte" },
    desc: {
      en: "Put everything in plain words.",
      es: "Escribir todo en palabras claras.",
    },
  },
};

const STEPS_UI: Record<"done" | "show" | "hide", Record<Lang, string>> = {
  done: { en: "All 8 steps checked.", es: "Los 8 pasos están listos." },
  show: { en: "Show steps", es: "Ver pasos" },
  hide: { en: "Hide steps", es: "Ocultar pasos" },
};

export interface AgentStepsProps {
  steps: PipelineStepState[];
  collapsible?: boolean;
  defaultCollapsedWhenDone?: boolean;
  onDark?: boolean;
  className?: string;
}

export function AgentSteps({
  steps,
  collapsible = true,
  defaultCollapsedWhenDone = true,
  onDark = false,
  className,
}: AgentStepsProps) {
  const { lang } = useLanguage();

  const allDone = steps.length > 0 && steps.every((s) => s.status === "done");
  const activeStep = steps.find((s) => s.status === "active");
  const [collapsed, setCollapsed] = useState(allDone && defaultCollapsedWhenDone);

  useEffect(() => {
    if (allDone && collapsible && defaultCollapsedWhenDone) {
      setCollapsed(true);
    } else if (!allDone) {
      setCollapsed(false);
    }
  }, [allDone, collapsible, defaultCollapsedWhenDone]);

  const activeLabel = activeStep ? STEP_COPY[activeStep.id].label[lang] : "";

  if (allDone && collapsible && collapsed) {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border-2 px-4 py-3",
          onDark
            ? "border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] text-[var(--on-dark)]"
            : "border-[var(--ink)] bg-[var(--paper-2)] text-[var(--ink)]",
          className,
        )}
      >
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--action)] text-[var(--paper)]"
          >
            <svg width="13" height="10" viewBox="0 0 13 10" fill="none">
              <path
                d="M1.5 5L5 8.5L11.5 1.5"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="font-sans text-[length:var(--text-small)] font-semibold">
            {STEPS_UI.done[lang]}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-expanded={false}
          className={cn(
            "min-h-[44px] px-3 font-mono text-[length:var(--text-label)] uppercase tracking-[var(--tracking-label)] underline underline-offset-4 cursor-pointer bg-transparent border-0",
            onDark ? "text-[var(--sun)]" : "text-[var(--action)]",
          )}
        >
          {STEPS_UI.show[lang]}
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-[var(--radius-md)] border-2 p-4 sm:p-5",
        onDark
          ? "border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] text-[var(--on-dark)]"
          : "border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)]",
        className,
      )}
    >
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {allDone ? STEPS_UI.done[lang] : activeStep ? `${activeLabel}: ${STEP_COPY[activeStep.id].desc[lang]}` : ""}
      </div>

      {allDone && collapsible && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="ctl-label">{STEPS_UI.done[lang]}</span>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-expanded={true}
            className={cn(
              "min-h-[44px] px-2 font-mono text-[length:var(--text-label)] uppercase tracking-[var(--tracking-label)] underline underline-offset-4 cursor-pointer bg-transparent border-0",
              onDark ? "text-[var(--sun)]" : "text-[var(--action)]",
            )}
          >
            {STEPS_UI.hide[lang]}
          </button>
        </div>
      )}

      <ol className="m-0 grid list-none grid-cols-1 gap-2.5 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, idx) => {
          const copy = STEP_COPY[step.id];
          const isDone = step.status === "done";
          const isActive = step.status === "active";
          const isError = step.status === "error";

          return (
            <li
              key={step.id}
              aria-current={isActive ? "step" : undefined}
              className={cn(
                "flex items-start gap-2.5 rounded-[var(--radius-sm)] border p-3 transition-colors duration-150",
                onDark
                  ? isActive
                    ? "border-[var(--sun)] bg-[var(--on-dark-surface)]"
                    : isDone
                      ? "border-[var(--sage)] bg-transparent"
                      : "border-[var(--on-dark-border)] opacity-75"
                  : isActive
                    ? "border-[var(--action)] bg-[var(--tint-sage)]"
                    : isDone
                      ? "border-[var(--ink)] bg-[var(--paper-2)]"
                      : isError
                        ? "border-[var(--burgundy)] bg-[var(--tint-burgundy)]"
                        : "border-[var(--border-quiet)] bg-[var(--paper)] opacity-70",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 font-mono text-[length:var(--text-label)] font-semibold",
                  isDone
                    ? "border-[var(--ink)] bg-[var(--action)] text-[var(--paper)]"
                    : isActive
                      ? "ctl-step-active-dot border-[var(--ink)] bg-[var(--sun)] text-[var(--ink)]"
                      : isError
                        ? "border-[var(--ink)] bg-[var(--burgundy)] text-[var(--paper)]"
                        : onDark
                          ? "border-[var(--on-dark-border)] text-[var(--on-dark-2)]"
                          : "border-[var(--ink-2)] text-[var(--ink-2)]",
                )}
              >
                {isDone ? "✓" : idx + 1}
              </span>
              <div className="min-w-0">
                <div
                  className={cn(
                    "font-mono text-[length:var(--text-label)] font-semibold uppercase tracking-[var(--tracking-label)]",
                    onDark ? "text-[var(--on-dark)]" : "text-[var(--ink)]",
                  )}
                >
                  {copy.label[lang]}
                </div>
                <div
                  className={cn(
                    "mt-0.5 font-sans text-[length:var(--text-small)] leading-snug",
                    onDark ? "text-[var(--on-dark-2)]" : "text-[var(--ink-2)]",
                  )}
                >
                  {step.detail ?? copy.desc[lang]}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
