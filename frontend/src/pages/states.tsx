import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import { USStateMap } from "@/components/USStateMap";
import { Card, Field, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import {
  formatConfirmedCoverageLine,
  getCoverageSummary,
  getPlaceCoverage,
  getPlaceCoverageStatus,
} from "@/lib/coverage";
import {
  ALL_REGIONS,
  getAllStates,
  getStateDisplayName,
  matchesStateQuery,
  NATIONAL_LEGAL_AID,
  type StateRegion,
} from "@/lib/states";
import { getStateColorTheme } from "@/lib/state-colors";

const REGION_LABELS_ES: Record<"All" | StateRegion, string> = {
  All: "Todos",
  Northeast: "Noreste",
  South: "Sur",
  Midwest: "Medio Oeste",
  West: "Oeste",
  Territories: "Territorios",
};

export default function StatesPage() {
  const [, navigate] = useLocation();
  const { lang } = useLanguage();
  const t = useT(lang);

  const coverageSummary = getCoverageSummary();
  const coverageLead = formatConfirmedCoverageLine(lang, coverageSummary);

  usePageMeta(t("meta_states_title"), coverageLead, {
    path: "/states",
    lang,
    pageType: "states",
    breadcrumbs: [
      { name: "Check the Lease", path: "/" },
      { name: t("states_title"), path: "/states" },
    ],
  });

  const [query, setQuery] = useState("");
  const [region, setRegion] = useState<"All" | StateRegion>("All");

  const allStates = useMemo(() => getAllStates(), []);

  const filtered = useMemo(() => {
    return allStates.filter((s) => {
      const matchesRegion = region === "All" || s.region === region;
      return matchesRegion && matchesStateQuery(s, query);
    });
  }, [allStates, query, region]);

  const handleMapClick = (code: string) => {
    navigate(`/states/${code.toLowerCase()}`);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Bold full-bleed header */}
        <section
          data-surface="dark"
          aria-labelledby="states-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-12 text-[var(--on-dark)] sm:py-16"
        >
          <div className="ctl-container">
            <h1 id="states-heading" className="ctl-display m-0 mb-3 text-[var(--on-dark)]">
              {t("states_title")}
            </h1>
            <p data-testid="states-coverage-lead" className="ctl-lead m-0 max-w-xl text-[var(--on-dark-2)]">
              {coverageLead}
            </p>
          </div>
        </section>

        {/* Mobile puts search + list FIRST, map below; desktop shows map first */}
        <div className="flex flex-col">
          {/* Map */}
          <section
            aria-label={lang === "es" ? "Mapa de estados" : "US states map"}
            className="order-2 bg-[var(--paper)] py-10 md:order-1"
          >
            <div className="ctl-container max-w-4xl">
              <USStateMap onStateClick={handleMapClick} />
            </div>
          </section>

          {/* Search + place list */}
          <section
            aria-labelledby="directory-heading"
            className="order-1 bg-[var(--paper)] pt-10 pb-8 md:order-2 md:pt-0 md:pb-14"
          >
            <div className="ctl-container">
              <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                <div className="w-full md:max-w-sm">
                  <Field
                    id="state-search"
                    label={t("states_search_label")}
                    inputProps={{
                      type: "search",
                      value: query,
                      onChange: (e) => setQuery(e.target.value),
                      placeholder: t("states_search_placeholder"),
                    }}
                  />
                </div>

                <div
                  role="group"
                  aria-label={lang === "es" ? "Filtrar por región" : "Filter by region"}
                  className="flex flex-wrap gap-2"
                >
                  {ALL_REGIONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={region === r}
                      onClick={() => setRegion(r)}
                      className={
                        region === r
                          ? "min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--navy)] px-4 font-sans text-[length:var(--text-small)] font-semibold text-[var(--paper)] cursor-pointer"
                          : "min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper)] px-4 font-sans text-[length:var(--text-small)] font-medium text-[var(--ink)] hover:bg-[var(--paper-2)] cursor-pointer"
                      }
                    >
                      {lang === "es" ? REGION_LABELS_ES[r] : r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 id="directory-heading" className="ctl-label m-0 text-[var(--ink-2)]">
                  {filtered.length}{" "}
                  {lang === "es" ? "lugares" : filtered.length === 1 ? "place" : "places"}
                </h2>

                <div
                  data-testid="states-status-legend"
                  className="flex flex-wrap items-center gap-x-4 gap-y-1.5"
                >
                  <span className="inline-flex items-center gap-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-sm)] border-2 border-solid border-[var(--ink)] bg-[var(--sun)] font-mono text-[11px] font-bold leading-none text-[var(--ink)]"
                    >
                      ✓
                    </span>
                    <span>{t("coverage_status_confirmed")}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-sans text-[length:var(--text-small)] font-medium text-[var(--ink-2)]">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-sm)] border-2 border-dashed border-[var(--ink)] bg-[var(--paper-2)] font-mono text-[11px] font-bold leading-none text-[var(--ink)]"
                    >
                      ·
                    </span>
                    <span>{t("coverage_status_checking")}</span>
                  </span>
                </div>
              </div>

              {filtered.length === 0 ? (
                <Card padding="lg" shadow="none" surface="paper-2">
                  <p className="ctl-body m-0 text-[var(--ink-2)]">
                    {lang === "es"
                      ? `No hay nada para "${query}". Prueba otro nombre.`
                      : `Nothing for "${query}". Check the spelling.`}
                  </p>
                </Card>
              ) : (
                <div data-testid="states-grid" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filtered.map((state) => {
                    const theme = getStateColorTheme(state.code);
                    const displayName = getStateDisplayName(state.code, lang);
                    const cov = getPlaceCoverage(state.code);
                    const status = getPlaceCoverageStatus(state.code);
                    const isConfirmed = status === "confirmed";
                    return (
                      <Link
                        key={state.code}
                        href={`/states/${state.code.toLowerCase()}`}
                        data-coverage-status={status}
                        className={
                          isConfirmed
                            ? "ctl-card-interactive flex min-h-[76px] items-center justify-between gap-3 rounded-[var(--radius-md)] border-2 border-solid border-[var(--ink)] bg-[var(--paper)] p-4 text-[var(--ink)] no-underline shadow-[var(--shadow-control)]"
                            : "ctl-card-interactive flex min-h-[76px] items-center justify-between gap-3 rounded-[var(--radius-md)] border-2 border-dashed border-[var(--ink)] bg-[var(--paper)] p-4 text-[var(--ink)] no-underline shadow-[var(--shadow-control)]"
                        }
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={
                              isConfirmed
                                ? theme.surface === "dark"
                                  ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-2 border-solid border-[var(--ink)] font-mono text-[length:var(--text-label)] font-bold text-[var(--paper)]"
                                  : "flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-2 border-solid border-[var(--ink)] font-mono text-[length:var(--text-label)] font-bold text-[var(--ink)]"
                                : "flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-2 border-dashed border-[var(--ink)] bg-[var(--paper-2)] font-mono text-[length:var(--text-label)] font-bold text-[var(--ink)]"
                            }
                            style={isConfirmed ? { backgroundColor: theme.bgVar } : undefined}
                          >
                            {state.code}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate font-display text-[length:var(--text-lead)] font-medium leading-tight text-[var(--ink)]">
                              {displayName}
                            </div>
                            <div className="mt-1">
                              {isConfirmed ? (
                                <span className="ctl-label inline-flex items-center gap-1 rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--sun)] px-2 py-0.5 text-[var(--ink)]">
                                  <span aria-hidden="true">✓</span>
                                  <span>
                                    {t("coverage_status_confirmed")} · {cov.confirmed}
                                  </span>
                                </span>
                              ) : (
                                <span className="ctl-label inline-flex items-center gap-1 text-[var(--ink-2)]">
                                  <span aria-hidden="true">·</span>
                                  <span>{t("coverage_status_checking")}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span aria-hidden="true" className="font-sans text-[length:var(--text-lead)] text-[var(--action)]">
                          →
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* National Legal Help */}
        <section
          aria-labelledby="national-help-heading"
          className="border-t-2 border-[var(--ink)] bg-[var(--paper-2)] py-12 sm:py-16"
        >
          <div className="ctl-container">
            <h2 id="national-help-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
              {t("states_national_heading")}
            </h2>
            <p className="ctl-body m-0 mb-6 max-w-2xl text-[var(--ink-2)]">
              {t("states_national_desc")}
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {NATIONAL_LEGAL_AID.map((org) => (
                <a
                  key={org.name}
                  href={org.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ctl-card-interactive flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-5 text-[var(--ink)] no-underline shadow-[var(--shadow-control)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      lang={lang === "es" ? "en" : undefined}
                      className="font-display text-[length:var(--text-lead)] font-medium leading-snug text-[var(--ink)]"
                    >
                      {org.name}
                    </span>
                    <span aria-hidden="true" className="font-mono text-[var(--action)]">
                      ↗
                    </span>
                  </div>
                  <p lang={lang === "es" ? "en" : undefined} className="ctl-small m-0 text-[var(--ink-2)]">
                    {org.desc}
                  </p>
                  <span className="sr-only">
                    {lang === "es" ? " (se abre en una nueva pestaña)" : " (opens in a new tab)"}
                  </span>
                </a>
              ))}
            </div>

            <div className="mt-8">
              <Notice />
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
