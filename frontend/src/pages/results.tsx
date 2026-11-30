import React, { useEffect, useMemo, useState } from "react";
import { useRoute } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import { HomeFinal } from "@/components/illustrations/HomeFinal";
import {
  AgentSteps,
  AskPanel,
  Button,
  Card,
  ColorBlock,
  EmptyState,
  Field,
  FlagCard,
  Footer,
  Nav,
  Notice,
} from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { getStateName } from "@/lib/states";
import {
  loadScanFromSession,
  PIPELINE_STEP_IDS,
  submitFeedback,
  type ScanIntake,
  type ScanResult,
  type Severity,
} from "@/lib/api";
import { buildMockScanResult } from "@/lib/mock-scan";
import { track } from "@/lib/analytics";

const SEVERITY_RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

const DEFAULT_DEMO_INTAKE: ScanIntake = {
  state: "CA",
  stage: "before",
  perspective: "renter",
  isParent: false,
  receivesHousingAid: false,
  isStudent: false,
  reviewingForSomeoneElse: false,
  language: "en",
};

export default function Results() {
  const [, params] = useRoute("/results/:id");
  const routeId = params?.id ?? "demo";
  const isDemo = routeId === "demo";

  const { lang } = useLanguage();
  const t = useT(lang);

  const [{ intake, result }, setLoaded] = useState<{
    intake: ScanIntake | null;
    result: ScanResult | null;
  }>(() => {
    if (isDemo) {
      const demoIntake = { ...DEFAULT_DEMO_INTAKE, language: lang };
      return { intake: demoIntake, result: buildMockScanResult(demoIntake, "demo") };
    }
    return loadScanFromSession();
  });

  useEffect(() => {
    if (isDemo) {
      const demoIntake = { ...DEFAULT_DEMO_INTAKE, language: lang };
      setLoaded({ intake: demoIntake, result: buildMockScanResult(demoIntake, "demo") });
    } else {
      setLoaded(loadScanFromSession());
    }
  }, [isDemo, lang, routeId]);

  const [checkedQuestions, setCheckedQuestions] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState("");
  const [includeScan, setIncludeScan] = useState(false);
  const [reportSending, setReportSending] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [rating, setRating] = useState<"up" | "down" | null>(null);

  const stateCode = result?.state ?? intake?.state ?? "CA";
  const stateName = getStateName(stateCode);

  usePageMeta(
    result
      ? `${stateName} ${t("results_eyebrow")} · Check the Lease`
      : `${t("results_eyebrow")} · Check the Lease`,
    lang === "es"
      ? "Resumen de cláusulas señaladas, protecciones faltantes y preguntas para revisar en tu contrato de arrendamiento."
      : "Summary of flagged lease clauses with state citations, missing protections, and questions to raise.",
  );

  // Sort flags strictly by severity: high -> medium -> low
  const sortedIssues = useMemo(() => {
    if (!result) return [];
    return [...result.potential_issues].sort(
      (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
    );
  }, [result]);

  // Compute missing protections once so tiles and summary sentence ALWAYS use the same numbers
  const allProts = useMemo(() => {
    if (!result) return [];
    if (intake?.perspective === "landlord") {
      return result.missing_protections.landlord;
    }
    return [
      ...result.missing_protections.renter,
      ...result.missing_protections.landlord.filter(
        (p) =>
          p.helps === "both" &&
          !result.missing_protections.renter.some((r) => r.title === p.title),
      ),
    ];
  }, [result, intake?.perspective]);

  const questions = result?.questions ?? [];

  const counts = {
    flags: sortedIssues.length,
    high: sortedIssues.filter((i) => i.severity === "high").length,
    medium: sortedIssues.filter((i) => i.severity === "medium").length,
    low: sortedIssues.filter((i) => i.severity === "low").length,
    missing: allProts.length,
    questions: questions.length,
  };

  useEffect(() => {
    if (!result) return;
    track("results_viewed", {
      state: result.state,
      language: lang,
      perspective: intake?.perspective ?? "renter",
      stage: intake?.stage ?? "before",
      issue_count: counts.flags,
      high_count: counts.high,
      medium_count: counts.medium,
      low_count: counts.low,
      missing_count: counts.missing,
      question_count: counts.questions,
      escalated: result.escalated,
      mode: result.mode,
    });
  }, [result?.id]);

  // Consistent summary sentence guaranteed to match tile counts
  const consistentSummary = useMemo(() => {
    if (!result) return "";
    if (lang === "es") {
      return `Este contrato de ${stateName} tiene ${counts.flags} cláusulas señaladas (${counts.high} de riesgo alto), ${counts.missing} protecciones faltantes y ${counts.questions} preguntas para hacer. Cada cita legal y texto citado fue verificado en código.`;
    }
    return `This ${stateName} lease has ${counts.flags} flagged clause${counts.flags === 1 ? "" : "s"} (${counts.high} high severity), ${counts.missing} missing protection${counts.missing === 1 ? "" : "s"}, and ${counts.questions} question${counts.questions === 1 ? "" : "s"} to raise. Every citation and lease quote below is checked in code.`;
  }, [result, lang, stateName, counts.flags, counts.high, counts.missing, counts.questions]);

  const completedSteps = useMemo(
    () => PIPELINE_STEP_IDS.map((id) => ({ id, status: "done" as const })),
    [],
  );

  const handleCopy = async () => {
    if (!result) return;
    const lines = [
      `Check the Lease · ${stateName}`,
      consistentSummary,
      "",
      `Flagged clauses (${counts.flags}):`,
      ...sortedIssues.map(
        (item) => `- [${item.severity.toUpperCase()}] ${item.title}${item.citation ? ` (${item.citation})` : ""}`,
      ),
      "",
      `Missing protections (${counts.missing}):`,
      ...allProts.map((p) => `- ${p.title}`),
      "",
      `Questions to ask (${counts.questions}):`,
      ...questions.map((q, idx) => `${idx + 1}. ${q}`),
      "",
      t("notice_title"),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* clipboard unavailable */
    }
    track("exported_or_copied", { state: stateCode, language: lang, action: "copy" });
  };

  const handlePrint = () => {
    track("exported_or_copied", { state: stateCode, language: lang, action: "print" });
    window.print();
  };

  const handleRating = async (next: "up" | "down") => {
    if (!result) return;
    setRating(next);
    track("feedback_given", { state: stateCode, language: lang, rating: next });
    try {
      await submitFeedback({ scanId: result.id, kind: "rating", rating: next });
    } catch {
      /* ignore transient rating error */
    }
  };

  const handleWrongResultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result) return;
    setReportSending(true);
    try {
      await submitFeedback({
        scanId: result.id,
        kind: "wrong_result",
        comment: reportNote.trim() || undefined,
        includeScan,
      });
      track("wrong_result_reported", {
        state: stateCode,
        language: lang,
        include_scan: includeScan,
      });
      setReportSent(true);
      setReportNote("");
    } finally {
      setReportSending(false);
    }
  };

  if (!result) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        <SkipLink />
        <Nav />
        <main id="main" className="ctl-container flex flex-1 items-center justify-center py-16">
          <EmptyState
            title={t("results_empty_title")}
            body={t("results_empty_body")}
            actionLabel={t("nav_check_lease")}
            actionHref="/"
            secondaryLabel={t("home_sample_link")}
            secondaryHref="/results/demo"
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
        {/* ── Top Summary Band ── */}
        <section
          data-surface="dark"
          aria-labelledby="results-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-10 text-[var(--on-dark)] sm:py-14"
        >
          <div className="ctl-container">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <span className="ctl-label text-[var(--sun)]">
                {t("results_eyebrow")} · {stateName}
              </span>
              {(isDemo || result.mode === "mock") && (
                <span className="rounded-[var(--radius-sm)] border border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] px-2.5 py-0.5 font-mono text-[length:var(--text-label)] uppercase text-[var(--on-dark)]">
                  {t("results_demo_badge")}
                </span>
              )}
            </div>

            <h1 id="results-heading" className="ctl-h2 m-0 mb-4 max-w-3xl text-[var(--on-dark)]">
              {counts.high > 0
                ? lang === "es"
                  ? `${counts.high} cláusula${counts.high === 1 ? "" : "s"} de riesgo alto para revisar.`
                  : `${counts.high} high-severity clause${counts.high === 1 ? "" : "s"} flagged.`
                : lang === "es"
                  ? "Resumen de tu contrato."
                  : "Your lease check summary."}
            </h1>

            <p className="ctl-lead m-0 mb-8 max-w-2xl text-[var(--on-dark-2)]">
              {consistentSummary}
            </p>

            {/* Count tiles, sourced from exact same `counts` object */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[
                {
                  n: counts.flags,
                  label: t("results_tile_flags"),
                  accent: counts.high > 0 ? "bg-[var(--burgundy)] text-[var(--paper)]" : "bg-[var(--paper)] text-[var(--ink)]",
                  subClass: counts.high > 0 ? "text-[var(--on-dark-2)]" : "text-[var(--ink-2)]",
                },
                {
                  n: counts.missing,
                  label: t("results_tile_missing"),
                  accent: "bg-[var(--paper)] text-[var(--ink)]",
                  subClass: "text-[var(--ink-2)]",
                },
                {
                  n: counts.questions,
                  label: t("results_tile_questions"),
                  accent: "bg-[var(--paper)] text-[var(--ink)]",
                  subClass: "text-[var(--ink-2)]",
                },
              ].map((tile) => (
                <div
                  key={tile.label}
                  className={`rounded-[var(--radius-md)] border-2 border-[var(--ink)] p-5 shadow-[var(--shadow-card)] ${tile.accent}`}
                >
                  <div className="font-display text-[length:var(--text-display)] font-medium leading-none tracking-[-0.04em] tabular-nums">
                    {tile.n}
                  </div>
                  <div className={`ctl-small mt-3 font-semibold ${tile.subClass}`}>{tile.label}</div>
                </div>
              ))}
            </div>

            {/* Action bar */}
            <div className="mt-8 flex flex-wrap items-center gap-3 ctl-no-print">
              <Button variant="onDark" onClick={() => void handleCopy()}>
                {copied ? t("results_copied") : t("results_copy")}
              </Button>
              <Button variant="onDarkOutline" onClick={handlePrint}>
                {t("results_print")}
              </Button>
              <Button
                variant="onDarkOutline"
                onClick={() => {
                  setReportOpen((v) => !v);
                  setReportSent(false);
                }}
                aria-expanded={reportOpen}
              >
                {t("results_report_wrong")}
              </Button>

              <div className="ml-auto flex items-center gap-2">
                <span className="ctl-label text-[var(--on-dark-muted)]">
                  {lang === "es" ? "¿Útil?" : "Helpful?"}
                </span>
                <button
                  type="button"
                  aria-pressed={rating === "up"}
                  onClick={() => void handleRating("up")}
                  className={`min-h-[44px] rounded-[var(--radius-sm)] border-2 px-3 font-sans text-[length:var(--text-small)] font-semibold cursor-pointer ${
                    rating === "up"
                      ? "border-[var(--sun)] bg-[var(--sun)] text-[var(--ink)]"
                      : "border-[var(--on-dark-border)] bg-transparent text-[var(--on-dark)]"
                  }`}
                >
                  {lang === "es" ? "Sí" : "Yes"}
                </button>
                <button
                  type="button"
                  aria-pressed={rating === "down"}
                  onClick={() => void handleRating("down")}
                  className={`min-h-[44px] rounded-[var(--radius-sm)] border-2 px-3 font-sans text-[length:var(--text-small)] font-semibold cursor-pointer ${
                    rating === "down"
                      ? "border-[var(--sun)] bg-[var(--sun)] text-[var(--ink)]"
                      : "border-[var(--on-dark-border)] bg-transparent text-[var(--on-dark)]"
                  }`}
                >
                  {lang === "es" ? "No" : "No"}
                </button>
              </div>
            </div>
          </div>
        </section>

        <div className="ctl-container flex flex-col gap-10 py-10 sm:py-14">
          {/* Always-visible legal notice */}
          <Notice />

          {/* Report a wrong result drawer */}
          {reportOpen && (
            <Card padding="lg" shadow="ink" className="ctl-no-print">
              <h2 className="ctl-h3 m-0 mb-3 text-[var(--ink)]">{t("results_report_heading")}</h2>
              {reportSent ? (
                <p role="status" className="ctl-body m-0 font-semibold text-[var(--action)]">
                  {t("results_report_sent")}
                </p>
              ) : (
                <form onSubmit={handleWrongResultSubmit} className="flex flex-col gap-4">
                  <Field
                    id="wrong-result-note"
                    label={t("results_report_note_label")}
                    multiline
                    rows={3}
                    textareaProps={{
                      value: reportNote,
                      onChange: (e) => setReportNote(e.target.value),
                    }}
                  />
                  <label
                    htmlFor="include-scan-check"
                    className="flex min-h-[44px] cursor-pointer items-center gap-3 font-sans text-[length:var(--text-small)] text-[var(--ink)]"
                  >
                    <input
                      id="include-scan-check"
                      type="checkbox"
                      checked={includeScan}
                      onChange={(e) => setIncludeScan(e.target.checked)}
                      className="h-5 w-5 accent-[var(--action)]"
                    />
                    <span>{t("results_report_include")}</span>
                  </label>
                  <div className="flex gap-3">
                    <Button type="submit" variant="primary" loading={reportSending}>
                      {t("results_report_submit")}
                    </Button>
                    <Button variant="secondary" onClick={() => setReportOpen(false)}>
                      {lang === "es" ? "Cancelar" : "Cancel"}
                    </Button>
                  </div>
                </form>
              )}
            </Card>
          )}

          {/* Collapsed 8-step completion summary */}
          <AgentSteps steps={completedSteps} collapsible defaultCollapsedWhenDone />

          {/* Scan-level warnings */}
          {result.scan_warnings.length > 0 && (
            <div
              role="note"
              className="rounded-[var(--radius-md)] border-2 border-[var(--burgundy)] bg-[var(--tint-burgundy)] p-5"
            >
              {result.scan_warnings.map((w, i) => (
                <p key={i} className="ctl-small m-0 font-medium text-[var(--ink)]">
                  {w}
                </p>
              ))}
            </div>
          )}

          {/* ── 1. Flagged clauses sorted by severity ── */}
          <section aria-labelledby="flags-heading">
            <div className="mb-5">
              <div className="ctl-label mb-1 text-[var(--burgundy)]">01</div>
              <h2 id="flags-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                {t("results_section_flags")} ({counts.flags})
              </h2>
            </div>

            <div className="flex flex-col gap-5">
              {sortedIssues.map((issue) => (
                <FlagCard
                  key={issue.id}
                  severity={issue.severity}
                  title={issue.title}
                  explanation={issue.explanation}
                  quote={issue.original_quote}
                  matchedPhrase={issue.matched_phrase}
                  citation={issue.citation}
                  stateCode={stateCode}
                  confidence={issue.confidence}
                  escalated={issue.escalated}
                />
              ))}
            </div>
          </section>

          {/* ── 2. Key terms ── */}
          {result.key_terms.length > 0 && (
            <section aria-labelledby="terms-heading">
              <div className="mb-5">
                <div className="ctl-label mb-1 text-[var(--action)]">02</div>
                <h2 id="terms-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                  {t("results_section_terms")}
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {result.key_terms.map((term, idx) => (
                  <Card key={`${term.label}-${idx}`} padding="md" shadow="none" surface="paper-2">
                    <div className="ctl-label mb-1.5 text-[var(--action)]">{term.label}</div>
                    <div className="ctl-h3 text-[var(--ink)]">{term.value}</div>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {/* ── 3. Missing protections ── */}
          {allProts.length > 0 && (
            <section aria-labelledby="missing-heading">
              <div className="mb-5">
                <div className="ctl-label mb-1 text-[var(--navy)]">03</div>
                <h2 id="missing-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                  {t("results_section_missing")} ({counts.missing})
                </h2>
              </div>

              <div className="flex flex-col gap-4">
                {allProts.map((item, idx) => (
                  <Card
                    key={idx}
                    padding="md"
                    shadow="ink"
                    className="ctl-print-break-avoid border-t-[6px] border-t-[var(--clay)]"
                  >
                    <h3 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{item.title}</h3>
                    <p className="ctl-body m-0 text-[var(--ink-2)]">{item.explanation}</p>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {/* ── 4. Questions to ask ── */}
          {questions.length > 0 && (
            <section aria-labelledby="questions-heading">
              <div className="mb-5">
                <div className="ctl-label mb-1 text-[var(--navy)]">04</div>
                <h2 id="questions-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                  {t("results_section_questions")} ({counts.questions})
                </h2>
              </div>

              <Card padding="sm" shadow="ink">
                <ol className="m-0 list-none divide-y divide-[var(--border-quiet)] p-0">
                  {questions.map((q, idx) => {
                    const checked = Boolean(checkedQuestions[idx]);
                    return (
                      <li key={idx} className="py-3 first:pt-1 last:pb-1">
                        <label className="flex min-h-[44px] cursor-pointer items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCheckedQuestions((prev) => ({ ...prev, [idx]: !prev[idx] }))
                            }
                            className="mt-1 h-5 w-5 shrink-0 accent-[var(--action)] cursor-pointer"
                          />
                          <span
                            className={
                              checked
                                ? "ctl-body text-[var(--ink-2)] line-through"
                                : "ctl-body text-[var(--ink)]"
                            }
                          >
                            {q}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ol>
              </Card>
            </section>
          )}

          {/* ── Optional Parent considerations ── */}
          {result.parent_considerations && result.parent_considerations.length > 0 && (
            <section aria-labelledby="parents-heading">
              <h2 id="parents-heading" className="ctl-h2 m-0 mb-4 text-[var(--ink)]">
                {t("results_section_parents")}
              </h2>
              <div className="flex flex-col gap-4">
                {result.parent_considerations.map((item, idx) => (
                  <Card key={idx} padding="md" shadow="sage">
                    <h3 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{item.title}</h3>
                    <p className="ctl-body m-0 text-[var(--ink-2)]">{item.explanation}</p>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {/* ── Inline Ask panel (replaces floating chat button) ── */}
          <section aria-label={t("results_ask_heading")} className="ctl-no-print">
            <AskPanel
              stateCode={stateCode}
              stateName={stateName}
              scanId={result.id}
              heading={t("results_ask_heading")}
            />
          </section>

          {/* ── State guide + free legal aid CTA ── */}
          <ColorBlock tone="navy" shadow="ink" padding="md" className="ctl-no-print">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="ctl-label mb-1 text-[var(--sun)]">{stateName}</div>
                <p className="ctl-h3 m-0 text-[var(--on-dark)]">
                  {lang === "es"
                    ? `Reglas estatales y asistencia legal gratuita en ${stateName}.`
                    : `${stateName} rules, legal aid, and support programs.`}
                </p>
              </div>
              <Button href={`/states/${stateCode.toLowerCase()}`} variant="onDark">
                {t("results_state_help_cta")} →
              </Button>
            </div>
          </ColorBlock>

          {/* Always-visible legal notice at bottom too */}
          <Notice />

          {/* Closing hand-drawn illustration */}
          <div className="flex flex-col items-center gap-4 border-t border-[var(--border-quiet)] pt-8 text-center ctl-no-print">
            <HomeFinal size={110} />
            <Button href="/" variant="secondary">
              {t("results_check_another")}
            </Button>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
