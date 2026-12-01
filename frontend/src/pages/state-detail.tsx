import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import {
  AskPanel,
  Button,
  Card,
  EmptyState,
  Footer,
  Nav,
  Notice,
} from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { getStateByCode, type StateRule } from "@/lib/states";
import { getStateColorTheme } from "@/lib/state-colors";
import { track } from "@/lib/analytics";

// The housing programme entries have not been fact-checked (an independent audit found
// wrong and out-of-date entries), so they stay hidden until each one is checked.
const SHOW_HOUSING_PROGRAMS = false;

function StateRuleCard({ rule, index }: { rule: StateRule; index: number }) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const [lawOpen, setLawOpen] = useState(false);

  const citationText = rule.citation ?? "";
  const formattedLaw = citationText.includes("§") ? citationText : citationText ? `§ ${citationText}` : "";
  const hasPlain = Boolean(rule.plain);
  const displayRuleText = rule.plain ? rule.plain[lang] : rule.text;

  return (
    <Card padding="md" shadow="ink" className="flex flex-col justify-between gap-3">
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <span className="ctl-label text-[var(--ink-2)]">
            {String(index + 1).padStart(2, "0")}
          </span>
          <span
            data-testid="rule-check-status"
            className={
              rule.checked
                ? "ctl-label inline-flex items-center gap-1 rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--sun)] px-2 py-0.5 text-[var(--ink)]"
                : "ctl-label inline-flex items-center gap-1 rounded-[var(--radius-pill)] border-2 border-[var(--ink-2)] bg-transparent px-2 py-0.5 text-[var(--ink-2)]"
            }
          >
            {rule.checked && <span aria-hidden="true">✓</span>}
            {rule.checked ? t("state_rule_checked") : t("state_rule_unchecked")}
          </span>
        </div>
        <p className="ctl-body m-0 text-[var(--ink)]">{displayRuleText}</p>
      </div>

      {(formattedLaw || hasPlain) && (
        <div>
          <button
            type="button"
            onClick={() => setLawOpen((v) => !v)}
            aria-expanded={lawOpen}
            className="min-h-[44px] inline-flex items-center gap-1.5 bg-transparent border-0 p-0 font-sans text-[length:var(--text-small)] font-semibold text-[var(--action)] underline underline-offset-4 cursor-pointer"
          >
            <span>{lawOpen ? t("citation_hide_rule") : t("citation_view_rule")}</span>
          </button>

          {lawOpen && (
            <div className="mt-2 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-3.5 py-2.5 text-[var(--ink)]">
              {formattedLaw && (
                <div className="font-mono text-[length:var(--text-label)] font-semibold text-[var(--ink)]">
                  {formattedLaw}
                </div>
              )}
              {hasPlain && (
                <p className="ctl-small m-0 mt-1.5 text-[var(--ink-2)]">{rule.text}</p>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default function StateDetailPage() {
  const [, params] = useRoute("/states/:code");
  const rawCode = params?.code ?? "";
  const state = getStateByCode(rawCode);

  const { lang } = useLanguage();
  const t = useT(lang);
  const [showAllRules, setShowAllRules] = useState(false);

  usePageMeta(
    state
      ? lang === "es"
        ? `Reglas de renta en ${state.name} · Check the Lease`
        : `${state.name} renter rules · Check the Lease`
      : "State not found · Check the Lease",
    state
      ? lang === "es"
        ? `Ve las reglas principales para inquilinos y ayuda legal gratis en ${state.name}.`
        : `See the main renter rules, free legal help, and housing help in ${state.name}.`
      : "Find renter rules and free legal help in all 56 states and territories.",
  );

  useEffect(() => {
    setShowAllRules(false);
    if (state) {
      track("state_page_viewed", { state: state.code, language: lang });
    }
  }, [state?.code, lang]);

  if (!state) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        <SkipLink />
        <Nav />
        <main id="main" className="ctl-container flex flex-1 items-center justify-center py-16">
          <EmptyState
            title={lang === "es" ? "No encontramos ese estado." : "State not found."}
            body={
              lang === "es"
                ? "Elige uno de los 56 estados y territorios."
                : "Pick from all 56 states and territories."
            }
            actionLabel={t("state_back_all")}
            actionHref="/states"
          />
        </main>
        <Footer />
      </div>
    );
  }

  const theme = getStateColorTheme(state.code);
  const isDark = theme.surface === "dark";
  const visibleRules = showAllRules ? state.rights : state.rights.slice(0, 5);
  const hasMoreRules = state.rights.length > 5;

  const checkLabel =
    lang === "es"
      ? `Revisar un contrato de ${state.name}`
      : `Check a ${state.name} lease`;

  const subtitle =
    lang === "es"
      ? `Ve las reglas principales para inquilinos en ${state.name}.`
      : `See the main renter rules in ${state.name}.`;

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Screen 1: Full-bleed header in the state's OWN map colour */}
        <section
          data-surface={isDark ? "dark" : "light"}
          aria-labelledby="state-heading"
          style={{ backgroundColor: theme.bgVar }}
          className={
            isDark
              ? "border-b-2 border-[var(--ink)] py-14 text-[var(--on-dark)] sm:py-20"
              : "border-b-2 border-[var(--ink)] py-14 text-[var(--ink)] sm:py-20"
          }
        >
          <div className="ctl-container">
            <div className="mb-4">
              <Link
                href="/states"
                className={
                  isDark
                    ? "inline-flex min-h-[44px] items-center gap-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--on-dark)] underline underline-offset-4"
                    : "inline-flex min-h-[44px] items-center gap-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] no-underline underline underline-offset-4"
                }
              >
                ← {t("state_back_all")}
              </Link>
            </div>

            <h1
              id="state-heading"
              className={
                isDark
                  ? "ctl-display m-0 mb-3 text-[var(--on-dark)]"
                  : "ctl-display m-0 mb-3 text-[var(--ink)]"
              }
            >
              {state.name}
            </h1>

            <p
              className={
                isDark
                  ? "ctl-lead m-0 mb-8 max-w-xl text-[var(--on-dark-2)]"
                  : "ctl-lead m-0 mb-8 max-w-xl text-[var(--ink)]"
              }
            >
              {subtitle}
            </p>

            {/* Single filled primary CTA on screen */}
            <Button
              href={`/check?state=${state.code}`}
              variant={isDark ? "onDark" : "primary"}
              size="lg"
              className={
                isDark
                  ? "bg-[var(--sun)] text-[var(--ink)] hover:bg-[var(--paper)]"
                  : undefined
              }
            >
              {checkLabel}
            </Button>
          </div>
        </section>

        {/* Rules: show 5, then "Show all rules", law behind "See the law" */}
        <section aria-labelledby="rules-heading" className="bg-[var(--paper)] py-12 sm:py-16">
          <div className="ctl-container">
            <h2 id="rules-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
              {t("state_rules_heading")} ({state.rights.length})
            </h2>
            {state.lawCheck ? (
              <p
                data-testid="law-check-status"
                className="ctl-small m-0 mb-6 inline-flex items-center gap-2 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-3 py-2 font-semibold text-[var(--ink)]"
              >
                <span aria-hidden="true">✓</span>
                {`${t("state_law_checked_count")
                  .replace("{checked}", String(state.lawCheck.checkedCount))
                  .replace("{total}", String(state.lawCheck.totalCount))} · ${state.lawCheck.date[lang]}`}
              </p>
            ) : (
              <div
                data-testid="law-check-status"
                role="note"
                className="mb-6 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--sun)] px-4 py-3 text-[var(--ink)]"
              >
                <p className="ctl-body m-0 font-semibold">
                  <span aria-hidden="true">! </span>
                  {t("state_law_unchecked_title")}
                </p>
                <p className="ctl-small m-0 mt-1">{t("state_law_unchecked")}</p>
                <p className="ctl-small m-0 mt-1">{t("state_law_unchecked_body")}</p>
              </div>
            )}
            {lang === "es" && !state.rights.every((r) => Boolean(r.plain)) && (
              <p className="ctl-small m-0 -mt-4 mb-6 text-[var(--ink-2)]">
                Las citas y resúmenes originales de cada estado se muestran en inglés.
              </p>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {visibleRules.map((rule, idx) => (
                <StateRuleCard key={rule.id ?? idx} rule={rule} index={idx} />
              ))}
            </div>

            {hasMoreRules && (
              <div className="mt-6">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => setShowAllRules((v) => !v)}
                  aria-expanded={showAllRules}
                >
                  {showAllRules
                    ? t("state_show_less")
                    : t("state_show_more").replace(
                        "{count}",
                        String(state.rights.length - visibleRules.length),
                      )}
                </Button>
              </div>
            )}
          </div>
        </section>

        {/* Two short lists: Free legal help & Housing help */}
        {(state.legalAid.length > 0 || state.programs.length > 0) && (
          <section
            aria-label={t("state_legalaid_heading")}
            className="border-y-2 border-[var(--ink)] bg-[var(--paper-2)] py-12 sm:py-16"
          >
            <div className="ctl-container grid grid-cols-1 gap-10 lg:grid-cols-2">
              {state.legalAid.length > 0 && (
                <div>
                  <h2 id="legalaid-heading" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                    {t("state_legalaid_heading")}
                  </h2>
                  <ul className="m-0 flex list-none flex-col gap-3 p-0">
                    {state.legalAid.map((org) => (
                      <li key={org.name}>
                        <a
                          href={org.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ctl-card-interactive block rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-4 text-[var(--ink)] no-underline shadow-[var(--shadow-control)]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-display text-[length:var(--text-lead)] font-medium text-[var(--ink)]">
                              {org.name}
                            </span>
                            <span aria-hidden="true" className="font-mono text-[var(--action)]">
                              ↗
                            </span>
                          </div>
                          <p className="ctl-small m-0 mt-1 text-[var(--ink-2)]">{org.desc}</p>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {SHOW_HOUSING_PROGRAMS && state.programs.length > 0 && (
                <div>
                  <h2 id="programs-heading" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                    {t("state_programs_heading")}
                  </h2>
                  <ul className="m-0 flex list-none flex-col gap-3 p-0">
                    {state.programs.slice(0, 5).map((prog, idx) => (
                      <li key={`${prog.name}-${idx}`}>
                        <Card padding="sm" shadow="ink">
                          <div className="font-display text-[length:var(--text-lead)] font-medium text-[var(--ink)]">
                            {prog.name}
                          </div>
                          <div className="ctl-small mt-0.5 italic text-[var(--ink-2)]">
                            {prog.org}
                          </div>
                          <p className="ctl-small m-0 mt-2 text-[var(--ink)]">{prog.what}</p>
                        </Card>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Ask about this state's law */}
        <section aria-label={`Ask about ${state.name}'s law`} className="bg-[var(--paper)] py-12 sm:py-16">
          <div className="ctl-container flex flex-col gap-8">
            <AskPanel
              stateCode={state.code}
              stateName={state.name}
              heading={
                lang === "es"
                  ? `Pregunta sobre la ley de ${state.name}`
                  : `Ask about ${state.name}'s law`
              }
            />
            <Notice />
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
