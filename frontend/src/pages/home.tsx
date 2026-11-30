import React, { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import { StatePreviews } from "@/components/StatePreviews";
import { IconHouseSmall, IconUser } from "@/components/icons/Icon";
import {
  AgentSteps,
  BusyState,
  Button,
  Card,
  CitationChip,
  ColorBlock,
  ErrorState,
  FileDrop,
  FlagCard,
  Footer,
  Nav,
  Select,
} from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { getAllStates, getStateByCode, TERRITORY_CODES } from "@/lib/states";
import {
  ApiError,
  createInitialSteps,
  getApiMode,
  PIPELINE_STEP_IDS,
  runScan,
  saveScanToSession,
  SESSION_KEYS,
  type Perspective,
  type PipelineStepState,
  type ScanIntake,
  type SigningStage,
} from "@/lib/api";
import { buildMockScanResult } from "@/lib/mock-scan";
import { bucketFileSize, classifyFileType, track } from "@/lib/analytics";
import PhotoMovingSteps from "@assets/DTS_Chicago_to_LA_Alex_Tan_Photos_ID2720_1777779569750.webp";

function readInitialStateParam(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get("state");
    if (fromQuery) {
      const matched = getStateByCode(fromQuery);
      if (matched) return matched.code;
    }
    const stored = sessionStorage.getItem(SESSION_KEYS.preselectState);
    if (stored) {
      const matched = getStateByCode(stored);
      if (matched) return matched.code;
    }
  } catch {
    /* ignore */
  }
  return "";
}

export default function Home() {
  const [, navigate] = useLocation();
  const { lang } = useLanguage();
  const t = useT(lang);

  usePageMeta(
    lang === "es"
      ? "Check the Lease — Revisa tu contrato antes de firmar"
      : "Check the Lease — Check your lease before you sign",
    lang === "es"
      ? "Sube tu contrato, elige tu estado y ve qué cláusulas son riesgosas junto con la ley estatal. 527 reglas en 56 estados y territorios."
      : "Upload your lease, pick your state, and see what's risky alongside the state law that says so. 527 rules across 56 states and territories.",
  );

  // Form state — only file + state required; optional details default to renter, before signing
  const [file, setFile] = useState<File | null>(null);
  const [stateCode, setStateCode] = useState<string>(() => readInitialStateParam());
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [perspective, setPerspective] = useState<Perspective>("renter");
  const [stage, setStage] = useState<SigningStage>("before");
  const [isParent, setIsParent] = useState(false);
  const [receivesHousingAid, setReceivesHousingAid] = useState(false);
  const [isStudent, setIsStudent] = useState(false);
  const [reviewingForSomeoneElse, setReviewingForSomeoneElse] = useState(false);

  const [fileError, setFileError] = useState<string | null>(null);
  const [stateError, setStateError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanSteps, setScanSteps] = useState<PipelineStepState[]>(() => createInitialSteps());

  // Interactive demo steps for Section 3 ("How the agent works")
  const [demoSteps, setDemoSteps] = useState<PipelineStepState[]>(() =>
    PIPELINE_STEP_IDS.map((id) => ({ id, status: "done" })),
  );
  const [replayingDemo, setReplayingDemo] = useState(false);

  const sampleResult = useMemo(
    () =>
      buildMockScanResult(
        {
          state: "CA",
          stage: "before",
          perspective: "renter",
          isParent: false,
          receivesHousingAid: false,
          isStudent: false,
          reviewingForSomeoneElse: false,
          language: lang,
        },
        "demo",
      ),
    [lang],
  );

  const allStates = useMemo(() => getAllStates(), []);
  const stateGroups = useMemo(() => {
    const states = allStates
      .filter((s) => !TERRITORY_CODES.has(s.code))
      .map((s) => ({ value: s.code, label: s.name }));
    const territories = allStates
      .filter((s) => TERRITORY_CODES.has(s.code))
      .map((s) => ({ value: s.code, label: s.name }));
    return [
      { label: lang === "es" ? "Estados" : "States", options: states },
      { label: lang === "es" ? "DC y territorios" : "DC & Territories", options: territories },
    ];
  }, [allStates, lang]);

  useEffect(() => {
    track("landed", { page: "/", language: lang });
  }, [lang]);

  const handleFileChange = (next: File | null) => {
    setFile(next);
    if (next) {
      setFileError(null);
      track("upload_started", {
        language: lang,
        file_type: classifyFileType(next),
        file_size_bucket: bucketFileSize(next.size),
      });
      track("upload_succeeded", {
        language: lang,
        file_type: classifyFileType(next),
        file_size_bucket: bucketFileSize(next.size),
      });
    }
  };

  const handleMapSelect = (code: string) => {
    setStateCode(code);
    setStateError(null);
    try {
      sessionStorage.setItem(SESSION_KEYS.preselectState, code);
    } catch {
      /* ignore */
    }
  };

  const focusCheckForm = (opts?: { code?: string; persp?: Perspective }) => {
    if (opts?.code) {
      handleMapSelect(opts.code);
    }
    if (opts?.persp) {
      setPerspective(opts.persp);
      setDetailsOpen(true);
    }
    const el = document.getElementById("check-lease");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let invalid = false;

    if (!file) {
      setFileError(t("filedrop_err_missing"));
      invalid = true;
    }
    if (!stateCode) {
      setStateError(t("home_state_err"));
      invalid = true;
    }
    if (invalid || !file) return;

    const intake: ScanIntake = {
      state: stateCode,
      stage,
      perspective,
      isParent,
      receivesHousingAid,
      isStudent,
      reviewingForSomeoneElse,
      language: lang,
    };

    setIsScanning(true);
    setScanError(null);
    setIsBusy(false);
    setScanSteps(createInitialSteps());

    const startedAt = performance.now();
    track("scan_started", {
      state: stateCode,
      language: lang,
      perspective,
      stage,
      mode: getApiMode(),
    });

    try {
      const result = await runScan(file, intake, {
        onProgress: (steps) => setScanSteps(steps),
      });
      saveScanToSession(intake, result);
      track("scan_completed", {
        state: result.state,
        language: lang,
        perspective,
        stage,
        mode: result.mode,
        issue_count: result.potential_issues.length,
        high_count: result.potential_issues.filter((i) => i.severity === "high").length,
        medium_count: result.potential_issues.filter((i) => i.severity === "medium").length,
        low_count: result.potential_issues.filter((i) => i.severity === "low").length,
        missing_count: result.stats.missing_protections,
        question_count: result.questions.length,
        escalated: result.escalated,
        duration_ms: Math.round(performance.now() - startedAt),
      });
      navigate(`/results/${result.id}`);
    } catch (err) {
      setIsScanning(false);
      if (err instanceof ApiError && err.code === "busy") {
        setIsBusy(true);
      } else {
        setScanError(err instanceof Error ? err.message : t("state_error_title"));
      }
    }
  };

  const replayDemoSteps = async () => {
    if (replayingDemo) return;
    setReplayingDemo(true);
    const steps = createInitialSteps();
    setDemoSteps([...steps]);
    for (let i = 0; i < steps.length; i++) {
      steps[i] = { ...steps[i], status: "active" };
      setDemoSteps([...steps]);
      await new Promise((r) => setTimeout(r, 220));
      steps[i] = { ...steps[i], status: "done" };
      setDemoSteps([...steps]);
    }
    setReplayingDemo(false);
  };

  const sampleFlag = sampleResult.potential_issues[0];

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* ═══════════════ 1. HERO ON PLAIN PAPER ═══════════════ */}
        <section
          id="check-lease"
          aria-labelledby="hero-heading"
          className="border-b border-[var(--border-quiet)] py-6 sm:py-8 lg:py-10"
        >
          <div className="ctl-container">
            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
              {/* Left (and first on phones): headline, one sentence, FileDrop + state picker */}
              <div className="lg:col-span-7">
                <h1 id="hero-heading" className="ctl-display m-0 text-[var(--ink)]">
                  {t("home_h1_line1")}
                  <br />
                  <em className="italic text-[var(--navy)]">{t("home_h1_line2")}</em>
                </h1>

                <p className="ctl-lead m-0 mt-3 max-w-xl text-[var(--ink-2)]">
                  {t("home_lead")}
                </p>

                <form onSubmit={handleSubmit} noValidate className="mt-5 flex flex-col gap-3.5">
                  <FileDrop
                    file={file}
                    onFileChange={handleFileChange}
                    error={fileError}
                    onErrorChange={setFileError}
                    disabled={isScanning}
                  />

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                    <Select
                      id="hero-state-select"
                      label={t("home_state_label")}
                      placeholder={t("home_state_placeholder")}
                      groups={stateGroups}
                      value={stateCode}
                      onChange={(e) => {
                        setStateCode(e.target.value);
                        if (e.target.value) setStateError(null);
                      }}
                      error={stateError}
                      disabled={isScanning}
                      containerClassName="sm:col-span-7"
                    />

                    <div className="sm:col-span-5">
                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        loading={isScanning}
                        className="w-full"
                      >
                        {isScanning ? t("home_cta_running") : t("home_cta")}
                      </Button>
                    </div>
                  </div>

                  {/* Optional details toggle + sample report link */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setDetailsOpen((v) => !v)}
                      aria-expanded={detailsOpen}
                      aria-controls="optional-intake-details"
                      className="min-h-[44px] inline-flex items-center gap-1.5 bg-transparent border-0 p-0 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] underline underline-offset-4 cursor-pointer"
                    >
                      <span>{detailsOpen ? t("home_details_hide") : t("home_details_toggle")}</span>
                      <span aria-hidden="true">{detailsOpen ? "−" : "+"}</span>
                    </button>

                    <Button href="/results/demo" variant="link">
                      {t("home_sample_link")} →
                    </Button>
                  </div>

                  {detailsOpen && (
                    <Card id="optional-intake-details" surface="paper-2" shadow="none" padding="md">
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                        <fieldset className="m-0 border-0 p-0">
                          <legend className="ctl-label mb-2 text-[var(--ink-2)]">
                            {t("home_persp_label")}
                          </legend>
                          <div className="flex flex-wrap gap-2">
                            {(
                              [
                                ["renter", t("home_persp_renter")],
                                ["landlord", t("home_persp_landlord")],
                                ["both", t("home_persp_both")],
                              ] as const
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                aria-pressed={perspective === val}
                                onClick={() => setPerspective(val)}
                                className={
                                  perspective === val
                                    ? "min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--navy)] px-4 font-sans text-[length:var(--text-small)] font-semibold text-[var(--paper)] cursor-pointer"
                                    : "min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper)] px-4 font-sans text-[length:var(--text-small)] font-medium text-[var(--ink)] cursor-pointer"
                                }
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </fieldset>

                        <fieldset className="m-0 border-0 p-0">
                          <legend className="ctl-label mb-2 text-[var(--ink-2)]">
                            {t("home_stage_label")}
                          </legend>
                          <div className="flex flex-wrap gap-2">
                            {(
                              [
                                ["before", t("home_stage_before")],
                                ["already", t("home_stage_already")],
                              ] as const
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                aria-pressed={stage === val}
                                onClick={() => setStage(val)}
                                className={
                                  stage === val
                                    ? "min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--navy)] px-4 font-sans text-[length:var(--text-small)] font-semibold text-[var(--paper)] cursor-pointer"
                                    : "min-h-[44px] rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper)] px-4 font-sans text-[length:var(--text-small)] font-medium text-[var(--ink)] cursor-pointer"
                                }
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </fieldset>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[var(--border-quiet)] pt-4 sm:grid-cols-2">
                        {[
                          { id: "opt-parent", checked: isParent, set: setIsParent, label: t("home_opt_parent") },
                          { id: "opt-aid", checked: receivesHousingAid, set: setReceivesHousingAid, label: t("home_opt_aid") },
                          { id: "opt-student", checked: isStudent, set: setIsStudent, label: t("home_opt_student") },
                          { id: "opt-other", checked: reviewingForSomeoneElse, set: setReviewingForSomeoneElse, label: t("home_opt_other") },
                        ].map((item) => (
                          <label
                            key={item.id}
                            htmlFor={item.id}
                            className="flex min-h-[44px] cursor-pointer items-center gap-2.5 font-sans text-[length:var(--text-small)] text-[var(--ink)]"
                          >
                            <input
                              id={item.id}
                              type="checkbox"
                              checked={item.checked}
                              onChange={(e) => item.set(e.target.checked)}
                              className="h-5 w-5 accent-[var(--action)] cursor-pointer"
                            />
                            <span>{item.label}</span>
                          </label>
                        ))}
                      </div>
                    </Card>
                  )}

                  {getApiMode() === "mock" && (
                    <p className="ctl-small m-0 text-[var(--ink-2)]">{t("home_mock_note")}</p>
                  )}

                  {isScanning && (
                    <div className="mt-2">
                      <AgentSteps steps={scanSteps} collapsible={false} />
                    </div>
                  )}

                  {isBusy && <BusyState onRetry={() => setIsBusy(false)} />}

                  {scanError && (
                    <ErrorState message={scanError} onDismiss={() => setScanError(null)} />
                  )}
                </form>
              </div>

              {/* Right (and below upload on phone): signature dark clause -> burgundy risk card */}
              <div
                aria-label={t("example_caption")}
                className="flex flex-col gap-3 lg:col-span-5 lg:pt-2"
              >
                <div
                  data-surface="dark"
                  className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--surface-dark)] p-5 text-[var(--on-dark)] shadow-[var(--shadow-card)]"
                >
                  <div className="mb-3 flex items-center gap-2">
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[var(--burgundy)]" />
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[var(--sun)]" />
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[var(--sage)]" />
                    <span className="ctl-label ml-2 text-[var(--on-dark-2)]">
                      {t("example_from_lease")}
                    </span>
                  </div>
                  <p className="ctl-quote m-0 italic text-[var(--on-dark)]">
                    {t("example_clause")}
                  </p>
                </div>

                <div
                  aria-hidden="true"
                  className="text-center font-display text-[length:var(--text-h3)] leading-none text-[var(--burgundy)]"
                >
                  ↓
                </div>

                <ColorBlock tone="burgundy" shadow="ink" padding="md">
                  <div className="mb-3 inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1 font-mono text-[length:var(--text-label)] font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--burgundy)]">
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path
                        d="M8 2L14.5 13.5H1.5L8 2Z"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      <path d="M8 6.5V9.5M8 11.5V12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                    <span>{t("example_risk_badge")}</span>
                  </div>

                  <h2 className="ctl-h3 m-0 mb-2 text-[var(--on-dark)]">
                    {t("example_risk_title")}
                  </h2>
                  <p className="ctl-small m-0 mb-4 text-[var(--on-dark-2)]">
                    {t("example_risk_body")}
                  </p>
                  <CitationChip citation="Cal. Civ. Code § 1954" stateCode="CA" onDark />
                </ColorBlock>

                <p className="ctl-small m-0 text-center font-display italic text-[var(--ink-2)]">
                  {t("example_caption")}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════ 2. THE MAP ═══════════════ */}
        <StatePreviews
          selectedState={stateCode || "CA"}
          onSelectState={handleMapSelect}
          onUseStateForScan={(code) => focusCheckForm({ code })}
        />

        {/* ═══════════════ 3. HOW THE AGENT WORKS (ONE NAVY BLOCK) ═══════════════ */}
        <section aria-labelledby="agent-section-heading" className="pb-[var(--section-gap)]">
          <div className="ctl-container">
            <ColorBlock tone="navy" shadow="ink" padding="lg">
              <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="max-w-2xl">
                  <div className="ctl-label mb-2 text-[var(--sun)]">{t("agent_eyebrow")}</div>
                  <h2 id="agent-section-heading" className="ctl-h2 m-0 mb-3 text-[var(--on-dark)]">
                    {t("agent_heading")}
                  </h2>
                  <p className="ctl-body m-0 text-[var(--on-dark-2)]">{t("agent_lead")}</p>
                </div>

                <Button
                  variant="onDarkOutline"
                  size="md"
                  onClick={() => void replayDemoSteps()}
                  loading={replayingDemo}
                >
                  {t("agent_replay")}
                </Button>
              </div>

              <AgentSteps
                steps={demoSteps}
                collapsible={false}
                onDark
                className="mb-6"
              />

              {/* Real FlagCard output from the sample lease */}
              <div data-surface="light" className="mb-8 text-[var(--ink)]">
                <FlagCard
                  severity={sampleFlag.severity}
                  title={sampleFlag.title}
                  explanation={sampleFlag.explanation}
                  quote={sampleFlag.original_quote}
                  matchedPhrase={sampleFlag.matched_phrase}
                  citation={sampleFlag.citation}
                  stateCode="CA"
                  confidence={sampleFlag.confidence}
                  escalated={sampleFlag.escalated}
                />
              </div>

              {/* Three grounded proof points */}
              <div className="grid grid-cols-1 gap-4 border-t border-[var(--on-dark-border)] pt-6 sm:grid-cols-3">
                {[
                  { n: t("agent_proof_1_n"), l: t("agent_proof_1_l") },
                  { n: t("agent_proof_2_n"), l: t("agent_proof_2_l") },
                  { n: t("agent_proof_3_n"), l: t("agent_proof_3_l") },
                ].map((stat) => (
                  <div key={stat.l}>
                    <div className="font-display text-[length:var(--text-h2)] leading-none text-[var(--sun)]">
                      {stat.n}
                    </div>
                    <div className="ctl-small mt-1.5 text-[var(--on-dark-2)]">{stat.l}</div>
                  </div>
                ))}
              </div>
            </ColorBlock>
          </div>
        </section>

        {/* ═══════════════ 4. WHO IT IS FOR ═══════════════ */}
        <section
          id="who-its-for"
          aria-labelledby="who-heading"
          className="pb-[var(--section-gap)]"
        >
          <div className="ctl-container">
            <div className="mb-8">
              <div className="ctl-label mb-2 text-[var(--action)]">{t("who_eyebrow")}</div>
              <h2 id="who-heading" className="ctl-h2 m-0 text-[var(--ink)]">
                {t("who_heading_1")}{" "}
                <em className="italic text-[var(--ink-2)]">{t("who_heading_2")}</em>
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <ColorBlock id="renter-card" tone="navy" shadow="clay" padding="lg">
                <div className="mb-4">
                  <IconUser size={44} aria-hidden={true} />
                </div>
                <div className="ctl-label mb-2 text-[var(--sun)]">{t("who_renter_tag")}</div>
                <h3 className="ctl-h3 m-0 mb-3 text-[var(--on-dark)]">{t("who_renter_title")}</h3>
                <p className="ctl-body m-0 mb-6 text-[var(--on-dark-2)]">{t("who_renter_body")}</p>
                <Button
                  variant="onDark"
                  onClick={() => focusCheckForm({ persp: "renter" })}
                >
                  {t("who_renter_cta")} →
                </Button>
              </ColorBlock>

              <ColorBlock id="landlord-card" tone="forest" shadow="sage" padding="lg">
                <div className="mb-4">
                  <IconHouseSmall size={44} aria-hidden={true} />
                </div>
                <div className="ctl-label mb-2 text-[var(--sun)]">{t("who_landlord_tag")}</div>
                <h3 className="ctl-h3 m-0 mb-3 text-[var(--on-dark)]">{t("who_landlord_title")}</h3>
                <p className="ctl-body m-0 mb-6 text-[var(--on-dark-2)]">{t("who_landlord_body")}</p>
                <Button
                  variant="onDark"
                  onClick={() => focusCheckForm({ persp: "landlord" })}
                >
                  {t("who_landlord_cta")} →
                </Button>
              </ColorBlock>
            </div>
          </div>
        </section>

        {/* ═══════════════ 5. PHOTO BAND ═══════════════ */}
        <section aria-label={t("photo_band_title")}>
          <div className="relative h-56 overflow-hidden border-y-2 border-[var(--ink)] sm:h-72">
            <img
              loading="lazy"
              decoding="async"
              src={PhotoMovingSteps}
              alt="A person carries a moving box marked FRAGILE up the front steps of a brownstone building"
              className="block h-full w-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[var(--ink)] opacity-45"
            />
            <div className="ctl-container absolute inset-0 flex flex-col justify-end pb-6 sm:pb-10">
              <p className="ctl-h2 m-0 max-w-lg italic text-[var(--paper)]">
                {t("photo_band_title")}
              </p>
              <p className="ctl-small m-0 mt-1 text-[var(--on-dark-2)]">{t("photo_band_sub")}</p>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
