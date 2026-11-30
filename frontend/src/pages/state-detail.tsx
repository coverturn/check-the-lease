import { useEffect, useMemo, useState } from "react";
import { Link, useRoute } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import {
  AskPanel,
  Button,
  Card,
  CitationChip,
  EmptyState,
  Footer,
  Nav,
  Notice,
} from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { getStateByCode } from "@/lib/states";
import { track } from "@/lib/analytics";

const PROGRAM_CATEGORIES = [
  { id: "all", en: "All", es: "Todos" },
  { id: "rent-help", en: "Rental assistance", es: "Ayuda de renta" },
  { id: "emergency", en: "Emergency funds", es: "Emergencia" },
  { id: "families", en: "Families", es: "Familias" },
  { id: "seniors", en: "Seniors 60+", es: "Mayores 60+" },
  { id: "veterans", en: "Veterans", es: "Veteranos" },
  { id: "students", en: "Students", es: "Estudiantes" },
  { id: "disability", en: "Disability", es: "Discapacidad" },
  { id: "income-based", en: "Income-based", es: "Por ingresos" },
] as const;

export default function StateDetailPage() {
  const [, params] = useRoute("/states/:code");
  const rawCode = params?.code ?? "";
  const state = getStateByCode(rawCode);

  const { lang } = useLanguage();
  const t = useT(lang);
  const [category, setCategory] = useState<string>("all");

  usePageMeta(
    state
      ? lang === "es"
        ? `Leyes de arrendamiento y asistencia legal en ${state.name} — Check the Lease`
        : `${state.name} lease rules & free legal aid — Check the Lease`
      : "State not found — Check the Lease",
    state
      ? lang === "es"
        ? `Consulta ${state.rights.length} reglas de inquilinos con citas legales, asistencia legal gratuita y programas de vivienda en ${state.name}.`
        : `Read ${state.rights.length} statute-cited lease rules, free legal aid organizations, and housing support programs for ${state.name}.`
      : "Find state lease rules and free legal aid across 56 US states and territories.",
  );

  useEffect(() => {
    if (state) {
      track("state_page_viewed", { state: state.code, language: lang });
    }
  }, [state?.code, lang]);

  const filteredPrograms = useMemo(() => {
    if (!state) return [];
    if (category === "all") return state.programs;
    return state.programs.filter((p) => p.category === category);
  }, [state, category]);

  if (!state) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        <SkipLink />
        <Nav />
        <main id="main" className="ctl-container flex flex-1 items-center justify-center py-16">
          <EmptyState
            title={lang === "es" ? "Estado no encontrado" : "State guide not found"}
            body={
              lang === "es"
                ? "No encontramos una guía para ese código. Explora las 56 jurisdicciones."
                : "We could not find a guide for that code. Browse all 56 states and territories."
            }
            actionLabel={t("state_back_all")}
            actionHref="/states"
          />
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Navy header band */}
        <section
          data-surface="dark"
          aria-labelledby="state-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-10 text-[var(--on-dark)] sm:py-14"
        >
          <div className="ctl-container">
            <div className="mb-4">
              <Link
                href="/states"
                className="inline-flex min-h-[44px] items-center gap-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--sun)] no-underline hover:underline underline-offset-4"
              >
                ← {t("state_back_all")}
              </Link>
            </div>

            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <div>
                <div className="ctl-label mb-2 text-[var(--on-dark-2)]">
                  {state.isTerritory
                    ? lang === "es"
                      ? "Territorio de EE. UU."
                      : "US Territory"
                    : lang === "es"
                      ? "Guía estatal"
                      : "State guide"}{" "}
                  · {state.code}
                </div>
                <h1 id="state-heading" className="ctl-display m-0 text-[var(--on-dark)]">
                  {state.name}
                </h1>
                <p className="ctl-lead m-0 mt-3 max-w-2xl text-[var(--on-dark-2)]">
                  {state.rights.length} {lang === "es" ? "reglas con citas" : "statute-cited rules"} ·{" "}
                  {state.legalAid.length}{" "}
                  {lang === "es" ? "organizaciones de asistencia legal" : "free legal aid links"} ·{" "}
                  {state.programs.length}{" "}
                  {lang === "es" ? "programas de apoyo" : "support programs"}
                </p>
              </div>

              <Button
                href={`/?state=${state.code}`}
                variant="onDark"
                size="lg"
                className="shrink-0"
              >
                {t("state_check_cta")} →
              </Button>
            </div>
          </div>
        </section>

        <div className="ctl-container flex flex-col gap-12 py-10 sm:py-14">
          <Notice />

          {/* 1. State rules with citations */}
          <section aria-labelledby="rules-heading">
            <div className="mb-5">
              <div className="ctl-label mb-1 text-[var(--action)]">01</div>
              <h2 id="rules-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                {t("state_rules_heading")} ({state.rights.length})
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {state.rights.map((rule, idx) => (
                <Card key={idx} padding="md" shadow="ink" className="flex flex-col justify-between gap-3">
                  <div>
                    <div className="ctl-label mb-2 text-[var(--ink-2)]">
                      {state.code} · {String(idx + 1).padStart(2, "0")}
                    </div>
                    <p className="ctl-body m-0 text-[var(--ink)]">{rule.text}</p>
                  </div>
                  {rule.citation && (
                    <div>
                      <CitationChip citation={rule.citation} />
                    </div>
                  )}
                </Card>
              ))}
            </div>
          </section>

          {/* 2. Ask about this state's law */}
          <section aria-label={t("state_ask_heading")}>
            <AskPanel
              stateCode={state.code}
              stateName={state.name}
              heading={
                lang === "es"
                  ? `Pregunta sobre la ley de ${state.name}`
                  : `Ask about ${state.name}'s law`
              }
            />
          </section>

          {/* 3. Free legal aid */}
          {state.legalAid.length > 0 && (
            <section aria-labelledby="legalaid-heading">
              <div className="mb-5">
                <div className="ctl-label mb-1 text-[var(--navy)]">02</div>
                <h2 id="legalaid-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                  {t("state_legalaid_heading")} ({state.legalAid.length})
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {state.legalAid.map((org) => (
                  <a
                    key={org.name}
                    href={org.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ctl-card-interactive flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-5 text-[var(--ink)] no-underline shadow-[var(--shadow-control)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="ctl-h3 m-0 text-[var(--ink)]">{org.name}</h3>
                      <span aria-hidden="true" className="font-mono text-[length:var(--text-lead)] text-[var(--action)]">
                        ↗
                      </span>
                    </div>
                    <p className="ctl-small m-0 text-[var(--ink-2)]">{org.desc}</p>
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* 4. Support programs */}
          {state.programs.length > 0 && (
            <section aria-labelledby="programs-heading">
              <div className="mb-5">
                <div className="ctl-label mb-1 text-[var(--clay)]">03</div>
                <h2 id="programs-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                  {t("state_programs_heading")} ({state.programs.length})
                </h2>
              </div>

              <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter programs">
                {PROGRAM_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={category === cat.id}
                    onClick={() => setCategory(cat.id)}
                    className={
                      category === cat.id
                        ? "min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--navy)] px-4 font-sans text-[length:var(--text-small)] font-semibold text-[var(--paper)] cursor-pointer"
                        : "min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper)] px-4 font-sans text-[length:var(--text-small)] font-medium text-[var(--ink)] hover:bg-[var(--paper-2)] cursor-pointer"
                    }
                  >
                    {lang === "es" ? cat.es : cat.en}
                  </button>
                ))}
              </div>

              {filteredPrograms.length === 0 ? (
                <Card padding="md" surface="paper-2" shadow="none">
                  <p className="ctl-small m-0 text-[var(--ink-2)]">
                    {lang === "es"
                      ? `No hay programas en esta categoría para ${state.name}.`
                      : `No programs listed in this category for ${state.name}.`}
                  </p>
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {filteredPrograms.map((prog, idx) => (
                    <Card key={`${prog.name}-${idx}`} padding="md" shadow="none" surface="paper-2">
                      <div className="ctl-label mb-1 text-[var(--action)]">{prog.category}</div>
                      <h3 className="ctl-h3 m-0 mb-1 text-[var(--ink)]">{prog.name}</h3>
                      <div className="ctl-small mb-3 italic text-[var(--ink-2)]">{prog.org}</div>
                      <p className="ctl-small m-0 mb-2 text-[var(--ink)]">
                        <strong>{lang === "es" ? "Quién califica: " : "Who: "}</strong>
                        {prog.who}
                      </p>
                      <p className="ctl-small m-0 text-[var(--ink-2)]">{prog.what}</p>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Bottom CTA */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-quiet)] pt-8">
            <Button href={`/?state=${state.code}`} variant="primary" size="lg">
              {t("state_check_cta")} →
            </Button>
            <Button href="/states" variant="secondary">
              {t("state_back_all")}
            </Button>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
