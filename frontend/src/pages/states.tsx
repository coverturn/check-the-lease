import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import { USFlag, USStateMap } from "@/components/USStateMap";
import { Card, Field, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import {
  ALL_REGIONS,
  getAllStates,
  NATIONAL_LEGAL_AID,
  STATE_TOTALS,
  type StateRegion,
} from "@/lib/states";

export default function StatesPage() {
  const [, navigate] = useLocation();
  const { lang } = useLanguage();
  const t = useT(lang);

  usePageMeta(
    lang === "es"
      ? "Guías estatales de inquilinos y asistencia legal — Check the Lease"
      : "State lease guides and free legal aid — Check the Lease",
    lang === "es"
      ? "Consulta 527 reglas de arrendamiento en 56 estados y territorios de EE. UU., además de asistencia legal gratuita y programas de vivienda."
      : "Browse 527 lease rules across 56 US states and territories, plus free legal aid and housing support programs.",
  );

  const [query, setQuery] = useState("");
  const [region, setRegion] = useState<"All" | StateRegion>("All");

  const allStates = useMemo(() => getAllStates(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allStates.filter((s) => {
      const matchesRegion = region === "All" || s.region === region;
      const matchesQuery =
        !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q);
      return matchesRegion && matchesQuery;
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
        {/* Header */}
        <section
          aria-labelledby="states-heading"
          className="border-b border-[var(--border-quiet)] py-10 sm:py-14"
        >
          <div className="ctl-container">
            <div className="mb-3 flex items-center gap-3">
              <USFlag width={52} height={28} />
              <span className="ctl-label text-[var(--action)]">
                {STATE_TOTALS.jurisdictions}{" "}
                {lang === "es" ? "estados y territorios" : "states & territories"} ·{" "}
                {STATE_TOTALS.rules} {lang === "es" ? "reglas" : "rules"}
              </span>
            </div>
            <h1 id="states-heading" className="ctl-display m-0 mb-3 text-[var(--ink)]">
              {t("states_title")}
            </h1>
            <p className="ctl-lead m-0 max-w-2xl text-[var(--ink-2)]">{t("states_lead")}</p>
          </div>
        </section>

        {/* Interactive Map */}
        <section aria-label={lang === "es" ? "Mapa de estados" : "US states map"} className="py-10">
          <div className="ctl-container">
            <USStateMap onStateClick={handleMapClick} />
          </div>
        </section>

        {/* Search + 56-state directory */}
        <section aria-labelledby="directory-heading" className="pb-14">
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
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <h2 id="directory-heading" className="ctl-label mb-4 text-[var(--ink-2)]">
              {filtered.length}{" "}
              {lang === "es"
                ? filtered.length === 1
                  ? "jurisdicción"
                  : "jurisdicciones"
                : filtered.length === 1
                  ? "jurisdiction"
                  : "jurisdictions"}
            </h2>

            {filtered.length === 0 ? (
              <Card padding="lg" shadow="none" surface="paper-2">
                <p className="ctl-body m-0 text-[var(--ink-2)]">
                  {lang === "es"
                    ? `No hay resultados para "${query}". Prueba otro nombre o código.`
                    : `No matches for "${query}". Try another state name or 2-letter code.`}
                </p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((state) => (
                  <Link
                    key={state.code}
                    href={`/states/${state.code.toLowerCase()}`}
                    className="ctl-card-interactive flex min-h-[72px] items-center justify-between gap-3 rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-4 text-[var(--ink)] no-underline shadow-[var(--shadow-control)]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] font-mono text-[length:var(--text-label)] font-bold text-[var(--ink)]">
                        {state.code}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-display text-[length:var(--text-lead)] font-medium leading-tight text-[var(--ink)]">
                          {state.name}
                        </div>
                        <div className="ctl-small text-[var(--ink-2)]">
                          {state.rights.length} {lang === "es" ? "reglas" : "rules"} ·{" "}
                          {state.legalAid.length} {lang === "es" ? "ayuda legal" : "legal aid"}
                        </div>
                      </div>
                    </div>
                    <span aria-hidden="true" className="font-sans text-[length:var(--text-lead)] text-[var(--action)]">
                      →
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* National Legal Aid & Housing Help (moved from /resources) */}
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
                  <div>
                    <div className="mb-1.5 flex items-start justify-between gap-2">
                      <span className="font-display text-[length:var(--text-lead)] font-medium leading-snug text-[var(--ink)]">
                        {org.name}
                      </span>
                      <span aria-hidden="true" className="font-mono text-[length:var(--text-small)] text-[var(--action)]">
                        ↗
                      </span>
                    </div>
                    <p className="ctl-small m-0 text-[var(--ink-2)]">{org.desc}</p>
                  </div>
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
