import React, { useEffect, useMemo, useState } from "react";
import { useRoute } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import { HomeFinal } from "@/components/illustrations/HomeFinal";
import {
  AskPanel,
  Button,
  Card,
  ColorBlock,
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
  submitFeedback,
  type ScanIntake,
  type ScanResult,
  type Severity,
} from "@/lib/api";
import { buildMockScanResult } from "@/lib/mock-scan";
import { track } from "@/lib/analytics";

const SEVERITY_RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

type FailureView = "clean" | "not-a-lease" | "wrong-state" | "error" | "unreadable" | null;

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

function readFailureParam(): FailureView {
  try {
    const val = new URLSearchParams(window.location.search).get("view");
    if (
      val === "clean" ||
      val === "not-a-lease" ||
      val === "wrong-state" ||
      val === "error" ||
      val === "unreadable"
    ) {
      return val;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function ReportStateVisual({
  kind,
}: {
  kind: "clean" | "not-a-lease" | "wrong-state" | "error" | "unreadable" | "empty";
}) {
  if (kind === "clean") {
    return (
      <div
        aria-hidden="true"
        className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--sun)] shadow-[var(--shadow-control)]"
      >
        <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
          <circle cx="24" cy="24" r="18" fill="var(--action)" stroke="var(--ink)" strokeWidth="2.8" />
          <path d="M16 24.5 L21.5 30 L33 18.5" stroke="var(--paper)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }
  if (kind === "wrong-state") {
    return (
      <div
        aria-hidden="true"
        className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--clay)] shadow-[var(--shadow-control)]"
      >
        <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
          <path
            d="M24 7 C32 7 38 13 38 21 C38 31 24 42 24 42 C24 42 10 31 10 21 C10 13 16 7 24 7 Z"
            fill="var(--paper)"
            stroke="var(--ink)"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="21" r="5" fill="var(--burgundy)" stroke="var(--ink)" strokeWidth="2.2" />
        </svg>
      </div>
    );
  }
  if (kind === "error" || kind === "unreadable") {
    return (
      <div
        aria-hidden="true"
        className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--burgundy)] shadow-[var(--shadow-control)]"
      >
        <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
          <path
            d="M24 8 L41 38 H7 Z"
            fill="var(--sun)"
            stroke="var(--ink)"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path d="M24 19 V28" stroke="var(--ink)" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="24" cy="33.5" r="2.2" fill="var(--ink)" />
        </svg>
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--sun)] shadow-[var(--shadow-control)]"
    >
      <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
        <path d="M13 8 H29 L36 15 V40 H13 Z" fill="var(--paper)" stroke="var(--ink)" strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M29 8 V15 H36" stroke="var(--ink)" strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M21 23 C21 20.8 27 20.8 27 23.5 C27 25.5 24 25.8 24 28" stroke="var(--ink)" strokeWidth="2.8" strokeLinecap="round" />
        <circle cx="24" cy="33" r="1.8" fill="var(--ink)" />
      </svg>
    </div>
  );
}

export default function Results() {
  const [, params] = useRoute("/results/:id");
  const routeId = params?.id ?? "demo";
  const isDemo = routeId === "demo";
  const failureView = readFailureParam();

  const { lang } = useLanguage();
  const t = useT(lang);

  const [{ intake, result }, setLoaded] = useState<{
    intake: ScanIntake | null;
    result: ScanResult | null;
  }>(() => {
    if (isDemo) {
      const demoIntake = { ...DEFAULT_DEMO_INTAKE, language: lang };
      const base = buildMockScanResult(demoIntake, "demo");
      if (failureView === "clean") {
        return {
          intake: demoIntake,
          result: { ...base, potential_issues: [], escalated: false, stats: { ...base.stats, potential_issues: 0 } },
        };
      }
      return { intake: demoIntake, result: base };
    }
    return loadScanFromSession();
  });

  useEffect(() => {
    if (isDemo) {
      const demoIntake = { ...DEFAULT_DEMO_INTAKE, language: lang };
      const base = buildMockScanResult(demoIntake, "demo");
      if (failureView === "clean") {
        setLoaded({
          intake: demoIntake,
          result: { ...base, potential_issues: [], escalated: false, stats: { ...base.stats, potential_issues: 0 } },
        });
      } else {
        setLoaded({ intake: demoIntake, result: base });
      }
    } else {
      setLoaded(loadScanFromSession());
    }
  }, [isDemo, lang, routeId, failureView]);

  const [checkedQuestions, setCheckedQuestions] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState("");
  const [includeScan, setIncludeScan] = useState(false);
  const [reportSending, setReportSending] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [rating, setRating] = useState<"up" | "down" | null>(null);
  const [activeTab, setActiveTab] = useState("section-flags");
  const [messageCopied, setMessageCopied] = useState(false);
  const [showAllFlags, setShowAllFlags] = useState(false);
  const [showAllTerms, setShowAllTerms] = useState(false);
  const [showAllMissing, setShowAllMissing] = useState(false);
  const [showAllQuestions, setShowAllQuestions] = useState(false);

  const stateCode = result?.state ?? intake?.state ?? "CA";
  const stateName = getStateName(stateCode);

  usePageMeta(
    result
      ? lang === "es"
        ? `Tu reporte de contrato de ${stateName} · Check the Lease`
        : `Your ${stateName} lease report · Check the Lease`
      : lang === "es"
        ? "Tu reporte de contrato · Check the Lease"
        : "Your lease report · Check the Lease",
    lang === "es"
      ? "Ve las partes riesgosas de tu contrato, lo que falta y preguntas para hacer."
      : "See what looks risky in your lease, what is missing, and questions to ask.",
  );

  const sortedIssues = useMemo(() => {
    if (!result) return [];
    return [...result.potential_issues].sort(
      (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
    );
  }, [result]);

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

  const resultId = result?.id;
  useEffect(() => {
    if (!resultId || typeof IntersectionObserver === "undefined") return;
    const sections = Array.from(document.querySelectorAll<HTMLElement>('section[id^="section-"]'));
    if (sections.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActiveTab(visible.target.id);
      },
      { rootMargin: "-25% 0px -60% 0px" },
    );
    sections.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [resultId]);

  useEffect(() => {
    if (!result || failureView) return;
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

  // Dedicated failure & clean-lease designed states (reachable in mock mode via ?view=...)
  if (
    failureView === "clean" ||
    failureView === "not-a-lease" ||
    failureView === "wrong-state" ||
    failureView === "unreadable" ||
    failureView === "error"
  ) {
    const stateConfig = {
      clean: {
        bg: "bg-[var(--forest)] text-[var(--on-dark)]",
        surface: "dark" as const,
        title: t("results_clean_title"),
        body: t("results_clean_body"),
        cta: t("results_check_another"),
        href: "/check",
        isAlert: false,
      },
      "not-a-lease": {
        bg: "bg-[var(--paper-2)] text-[var(--ink)]",
        surface: "light" as const,
        title: t("results_not_lease_title"),
        body: t("results_not_lease_body"),
        cta: t("results_not_lease_cta"),
        href: "/check",
        isAlert: true,
      },
      "wrong-state": {
        bg: "bg-[var(--paper-2)] text-[var(--ink)]",
        surface: "light" as const,
        title: t("results_wrong_state_title"),
        body: t("results_wrong_state_body"),
        cta: t("results_wrong_state_cta"),
        href: "/check",
        isAlert: true,
      },
      unreadable: {
        bg: "bg-[var(--paper-2)] text-[var(--ink)]",
        surface: "light" as const,
        title: t("results_unreadable_title"),
        body: t("results_unreadable_body"),
        cta: t("results_unreadable_cta"),
        href: "/check",
        isAlert: true,
      },
      error: {
        bg: "bg-[var(--paper-2)] text-[var(--ink)]",
        surface: "light" as const,
        title: t("state_error_title"),
        body: t("results_error_body"),
        cta: t("state_retry"),
        href: "/check",
        isAlert: true,
      },
    }[failureView];

    return (
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        <SkipLink />
        <Nav />
        <main
          id="main"
          data-surface={stateConfig.surface}
          className={`flex flex-1 items-center justify-center py-16 ${stateConfig.bg}`}
          role="main"
        >
          <div className="ctl-container max-w-lg text-center">
            <div
              data-surface="light"
              role={stateConfig.isAlert ? "alert" : "status"}
              className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-8 text-[var(--ink)] shadow-[var(--shadow-card)] sm:p-10"
            >
              <ReportStateVisual kind={failureView} />
              <h1 className="ctl-h2 m-0 mb-3 text-[var(--ink)]">{stateConfig.title}</h1>
              <p className="ctl-lead mx-auto m-0 mb-7 max-w-md text-[var(--ink-2)]">
                {stateConfig.body}
              </p>
              <Button href={stateConfig.href} variant="primary" size="lg">
                {stateConfig.cta}
              </Button>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!result) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        <SkipLink />
        <Nav />
        <main id="main" className="flex flex-1 items-center justify-center bg-[var(--paper-2)] py-16" role="main">
          <div className="ctl-container max-w-lg text-center">
            <div className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-8 text-[var(--ink)] shadow-[var(--shadow-card)] sm:p-10">
              <ReportStateVisual kind="empty" />
              <h1 className="ctl-h2 m-0 mb-3 text-[var(--ink)]">{t("results_empty_title")}</h1>
              <p className="ctl-lead mx-auto m-0 mb-7 max-w-md text-[var(--ink-2)]">
                {t("results_empty_body")}
              </p>
              <Button href="/check" variant="primary" size="lg">
                {t("nav_check_lease")}
              </Button>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const bigHeadline =
    counts.flags === 0
      ? t("results_clean_title")
      : lang === "es"
        ? `Encontramos ${counts.flags} ${counts.flags === 1 ? "cosa" : "cosas"} por revisar.`
        : `We found ${counts.flags} ${counts.flags === 1 ? "thing" : "things"} to check.`;

  const handleCopy = async () => {
    const lines = [
      `Check the Lease · ${stateName}`,
      bigHeadline,
      "",
      ...sortedIssues.map(
        (item) => `- [${item.severity.toUpperCase()}] ${item.title}${item.citation ? ` (${item.citation})` : ""}`,
      ),
      "",
      t("notice_title"),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* ignore */
    }
    track("exported_or_copied", { state: stateCode, language: lang, action: "copy" });
  };

  const handleCopyMessage = async () => {
    const text = [
      t("results_msg_intro"),
      "",
      ...questions.map((q) => `- ${q}`),
      "",
      t("results_msg_thanks"),
    ].join("\n");
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
      }
      setMessageCopied(true);
      setTimeout(() => setMessageCopied(false), 2500);
    } catch {
      /* ignore */
    }
    track("exported_or_copied", { state: stateCode, language: lang, action: "copy" });
  };

  const handlePrint = () => {
    track("exported_or_copied", { state: stateCode, language: lang, action: "print" });
    window.print();
  };

  const handleRating = async (next: "up" | "down") => {
    setRating(next);
    track("feedback_given", { state: stateCode, language: lang, rating: next });
    try {
      await submitFeedback({ scanId: result.id, kind: "rating", rating: next });
    } catch {
      /* ignore */
    }
  };

  const handleWrongResultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

  const tabs = [
    { id: "section-flags", label: t("results_tab_flags") },
    { id: "section-terms", label: t("results_tab_terms") },
    { id: "section-missing", label: t("results_tab_missing") },
    { id: "section-questions", label: t("results_tab_questions") },
    { id: "section-ask", label: t("results_tab_ask") },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Top bold full-bleed Navy block */}
        <section
          data-surface="dark"
          aria-labelledby="results-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-10 text-[var(--on-dark)] sm:py-14"
        >
          <div className="ctl-container">
            <div className="mb-3 flex flex-wrap items-center gap-2.5">
              <span className="ctl-label text-[var(--sun)]">
                {t("results_eyebrow")} · {stateName}
              </span>
              {(isDemo || result.mode === "mock") && (
                <span className="rounded-[var(--radius-pill)] border border-[var(--on-dark-border)] bg-[var(--on-dark-surface)] px-3 py-0.5 font-mono text-[length:var(--text-label)] uppercase text-[var(--on-dark)]">
                  {t("results_demo_badge")}
                </span>
              )}
            </div>

            <h1 id="results-heading" className="ctl-display m-0 mb-8 max-w-3xl text-[var(--on-dark)]">
              {bigHeadline}
            </h1>

            {/* Three large jump-link count tiles */}
            <div className="grid grid-cols-3 gap-3 sm:gap-4">
              {[
                {
                  href: "#section-flags",
                  n: counts.flags,
                  label: t("results_tile_flags"),
                  accent:
                    counts.high > 0
                      ? "bg-[var(--burgundy)] text-[var(--paper)]"
                      : "bg-[var(--sun)] text-[var(--ink)]",
                  subClass: counts.high > 0 ? "text-[var(--on-dark-2)]" : "text-[var(--ink)]",
                },
                {
                  href: "#section-missing",
                  n: counts.missing,
                  label: t("results_tile_missing"),
                  accent: "bg-[var(--paper)] text-[var(--ink)]",
                  subClass: "text-[var(--ink-2)]",
                },
                {
                  href: "#section-questions",
                  n: counts.questions,
                  label: t("results_tile_questions"),
                  accent: "bg-[var(--paper)] text-[var(--ink)]",
                  subClass: "text-[var(--ink-2)]",
                },
              ].map((tile) => (
                <a
                  key={tile.href}
                  href={tile.href}
                  onClick={() => setActiveTab(tile.href.slice(1))}
                  className={`ctl-card-interactive block rounded-[var(--radius-md)] border-2 border-[var(--ink)] p-4 sm:p-6 no-underline shadow-[var(--shadow-card)] ${tile.accent}`}
                >
                  <div className="font-display text-[length:var(--text-display)] font-medium leading-none tracking-[-0.04em] tabular-nums">
                    {tile.n}
                  </div>
                  <div className={`ctl-small mt-2 font-semibold ${tile.subClass}`}>{tile.label}</div>
                </a>
              ))}
            </div>

            {/* Quiet action bar: Copy and Save PDF only */}
            <div className="mt-7 flex flex-wrap items-center gap-3 ctl-no-print">
              <Button variant="onDark" size="md" onClick={() => void handleCopy()}>
                {copied ? t("results_copied") : t("results_copy")}
              </Button>
              <Button variant="onDarkOutline" size="md" onClick={handlePrint}>
                {t("results_print")}
              </Button>
            </div>
            <p className="ctl-small m-0 mt-3 text-[var(--on-dark-2)] ctl-no-print">{t("results_save_note")}</p>
          </div>
        </section>

        {/* Sticky section tabs */}
        <nav
          aria-label={lang === "es" ? "Secciones del reporte" : "Report sections"}
          className="sticky top-[var(--nav-height)] z-30 border-b-2 border-[var(--ink)] bg-[var(--paper-2)] ctl-no-print"
        >
          <div className="ctl-container flex gap-1 overflow-x-auto py-1">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <a
                  key={tab.id}
                  href={`#${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={isActive ? "location" : undefined}
                  className={
                    isActive
                      ? "inline-flex min-h-[44px] shrink-0 items-center rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--sun)] px-4 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] no-underline"
                      : "inline-flex min-h-[44px] shrink-0 items-center rounded-[var(--radius-pill)] px-4 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink-2)] no-underline hover:text-[var(--ink)]"
                  }
                >
                  {tab.label}
                </a>
              );
            })}
          </div>
        </nav>

        <div className="ctl-container flex flex-col gap-12 py-10 sm:py-14">
          <Notice />

          {/* 1. Flags: first card open, rest behind "Show why"; show 3 then "Show more" */}
          <section id="section-flags" aria-labelledby="flags-heading" className="scroll-mt-32">
            <h2 id="flags-heading" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
              {t("results_section_flags")} ({counts.flags})
            </h2>

            {sortedIssues.length === 0 ? (
              <Card padding="lg" shadow="sage" surface="paper-2">
                <h3 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{t("results_clean_title")}</h3>
                <p className="ctl-body m-0 text-[var(--ink-2)]">{t("results_clean_body")}</p>
              </Card>
            ) : (
              <>
                <div className="flex flex-col gap-4">
                  {(showAllFlags ? sortedIssues : sortedIssues.slice(0, 3)).map((issue, idx) => (
                    <FlagCard
                      key={issue.id}
                      severity={issue.severity}
                      title={issue.title}
                      explanation={issue.explanation}
                      quote={issue.original_quote}
                      matchedPhrase={issue.matched_phrase}
                      citation={issue.citation}
                      ruleId={issue.rule_ids[0]}
                      stateCode={stateCode}
                      confidence={issue.confidence}
                      verificationStatus={
                        issue.verification_status ??
                        (issue.rule_ids[0] ? result.rule_verifications?.[issue.rule_ids[0]] : undefined)
                      }
                      escalated={issue.escalated}
                      defaultOpen={idx === 0}
                    />
                  ))}
                </div>
                {sortedIssues.length > 3 && (
                  <div className="mt-5 ctl-no-print">
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => setShowAllFlags((v) => !v)}
                      aria-expanded={showAllFlags}
                    >
                      {showAllFlags
                        ? t("results_show_less")
                        : `${t("results_show_more")} (${sortedIssues.length - 3})`}
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>

          {/* 2. Key terms: show 4 then "Show more" */}
          {result.key_terms.length > 0 && (
            <section id="section-terms" aria-labelledby="terms-heading" className="scroll-mt-32">
              <h2 id="terms-heading" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                {t("results_section_terms")}
              </h2>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(showAllTerms ? result.key_terms : result.key_terms.slice(0, 4)).map((term, idx) => (
                  <Card key={`${term.label}-${idx}`} padding="sm" shadow="none" surface="paper-2">
                    <div className="ctl-label mb-1 text-[var(--action)]">{term.label}</div>
                    <div className="ctl-h3 text-[var(--ink)]">{term.value}</div>
                  </Card>
                ))}
              </div>

              {result.key_terms.length > 4 && (
                <div className="mt-5 ctl-no-print">
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => setShowAllTerms((v) => !v)}
                    aria-expanded={showAllTerms}
                  >
                    {showAllTerms
                      ? t("results_show_less")
                      : `${t("results_show_more")} (${result.key_terms.length - 4})`}
                  </Button>
                </div>
              )}
            </section>
          )}

          {/* 3. Missing: show 2 then "Show more" */}
          {allProts.length > 0 && (
            <section id="section-missing" aria-labelledby="missing-heading" className="scroll-mt-32">
              <h2 id="missing-heading" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                {t("results_section_missing")} ({counts.missing})
              </h2>

              <div className="flex flex-col gap-3">
                {(showAllMissing ? allProts : allProts.slice(0, 2)).map((item, idx) => (
                  <Card
                    key={idx}
                    padding="md"
                    shadow="ink"
                    className="ctl-print-break-avoid border-t-[6px] border-t-[var(--clay)]"
                  >
                    <h3 className="ctl-h3 m-0 mb-1.5 text-[var(--ink)]">{item.title}</h3>
                    <p className="ctl-body m-0 text-[var(--ink-2)]">{item.explanation}</p>
                  </Card>
                ))}
              </div>

              {allProts.length > 2 && (
                <div className="mt-5 ctl-no-print">
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => setShowAllMissing((v) => !v)}
                    aria-expanded={showAllMissing}
                  >
                    {showAllMissing
                      ? t("results_show_less")
                      : `${t("results_show_more")} (${allProts.length - 2})`}
                  </Button>
                </div>
              )}
            </section>
          )}

          {/* 4. Questions: show 3 then "Show more" */}
          {questions.length > 0 && (
            <section id="section-questions" aria-labelledby="questions-heading" className="scroll-mt-32">
              <h2 id="questions-heading" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                {t("results_section_questions")} ({counts.questions})
              </h2>

              <Card padding="sm" shadow="ink">
                <ol className="m-0 list-none divide-y divide-[var(--border-quiet)] p-0">
                  {(showAllQuestions ? questions : questions.slice(0, 3)).map((q, idx) => {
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

              {questions.length > 3 && (
                <div className="mt-5 ctl-no-print">
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => setShowAllQuestions((v) => !v)}
                    aria-expanded={showAllQuestions}
                  >
                    {showAllQuestions
                      ? t("results_show_less")
                      : `${t("results_show_more")} (${questions.length - 3})`}
                  </Button>
                </div>
              )}

              {questions.length > 0 && (
                <div className="mt-5 ctl-no-print">
                  <Button variant="primary" size="md" onClick={() => void handleCopyMessage()}>
                    {messageCopied ? t("results_copied") : t("results_msg_cta")}
                  </Button>
                </div>
              )}
            </section>
          )}

          {/* Optional Parent notes */}
          {result.parent_considerations && result.parent_considerations.length > 0 && (
            <section aria-labelledby="parents-heading">
              <h2 id="parents-heading" className="ctl-h2 m-0 mb-4 text-[var(--ink)]">
                {t("results_section_parents")}
              </h2>
              <div className="flex flex-col gap-3">
                {result.parent_considerations.map((item, idx) => (
                  <Card key={idx} padding="md" shadow="sage">
                    <h3 className="ctl-h3 m-0 mb-1.5 text-[var(--ink)]">{item.title}</h3>
                    <p className="ctl-body m-0 text-[var(--ink-2)]">{item.explanation}</p>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {/* 5. Ask */}
          <section id="section-ask" aria-label={t("results_ask_heading")} className="scroll-mt-32 ctl-no-print">
            <AskPanel
              stateCode={stateCode}
              stateName={stateName}
              scanId={result.id}
              heading={t("results_ask_heading")}
            />
          </section>

          {/* State rules + free help link */}
          <ColorBlock tone="forest" shadow="ink" padding="md" className="ctl-no-print">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="ctl-label mb-1 text-[var(--sun)]">{stateName}</div>
                <p className="ctl-h3 m-0 text-[var(--on-dark)]">
                  {lang === "es"
                    ? `Reglas y ayuda gratis en ${stateName}.`
                    : `${stateName} rules and free legal help.`}
                </p>
              </div>
              <Button href={`/states/${stateCode.toLowerCase()}`} variant="onDark">
                {t("results_state_help_cta")}
              </Button>
            </div>
          </ColorBlock>

          {/* Feedback & Report a mistake (moved from hero to bottom of report) */}
          <Card padding="md" shadow="ink" surface="paper-2" className="ctl-no-print">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span className="ctl-label text-[var(--ink)]">
                  {lang === "es" ? "¿Te sirvió?" : "Helpful?"}
                </span>
                {(["up", "down"] as const).map((val) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={rating === val}
                    onClick={() => void handleRating(val)}
                    className={
                      rating === val
                        ? "min-h-[44px] rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--sun)] px-4 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] cursor-pointer"
                        : "min-h-[44px] rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper)] px-4 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] hover:bg-[var(--tint-sun)] cursor-pointer"
                    }
                  >
                    {val === "up" ? (lang === "es" ? "Sí" : "Yes") : "No"}
                  </button>
                ))}
              </div>

              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  setReportOpen((v) => !v);
                  setReportSent(false);
                }}
                aria-expanded={reportOpen}
              >
                {t("results_report_wrong")}
              </Button>
            </div>

            {reportOpen && (
              <div className="mt-5 border-t border-[var(--border-quiet)] pt-5">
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
              </div>
            )}
          </Card>

          <div className="flex flex-col items-center gap-4 border-t border-[var(--border-quiet)] pt-8 text-center ctl-no-print">
            <HomeFinal size={100} />
            <Button href="/check" variant="secondary">
              {t("results_check_another")}
            </Button>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
