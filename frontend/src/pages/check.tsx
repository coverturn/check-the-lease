import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import { USStateMap } from "@/components/USStateMap";
import { BusyState, Button, ErrorState, Field, FileDrop, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { getAllStates, getStateByCode, getStateName } from "@/lib/states";
import {
  ApiError,
  getApiMode,
  runScan,
  saveScanToSession,
  type Perspective,
  type ScanIntake,
  type SigningStage,
} from "@/lib/api";
import { bucketFileSize, classifyFileType, track } from "@/lib/analytics";

type CheckStep = 1 | 2 | 3 | "progress";

function readInitialState(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("state");
    if (code) {
      const match = getStateByCode(code);
      if (match) return match.code;
    }
  } catch {
    /* ignore */
  }
  return "";
}

function readInitialStepOverride(): CheckStep | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const step = params.get("step");
    if (step === "1") return 1;
    if (step === "2") return 2;
    if (step === "3") return 3;
    if (step === "progress") return "progress";
  } catch {
    /* ignore */
  }
  return null;
}

export default function CheckPage() {
  const [, navigate] = useLocation();
  const { lang } = useLanguage();
  const t = useT(lang);

  usePageMeta(
    lang === "es"
      ? "Revisar mi contrato · Check the Lease"
      : "Check my lease · Check the Lease",
    lang === "es"
      ? "Elige tu estado, sube tu contrato y revisa las partes riesgosas."
      : "Pick your state, upload your lease, and see what looks risky.",
  );

  const initialState = useMemo(() => readInitialState(), []);
  const stepOverride = useMemo(() => readInitialStepOverride(), []);

  const [step, setStep] = useState<CheckStep>(() => {
    if (stepOverride) return stepOverride;
    return initialState ? 2 : 1;
  });
  const [stateCode, setStateCode] = useState<string>(initialState);
  const [stateQuery, setStateQuery] = useState("");
  const [stateError, setStateError] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const [perspective, setPerspective] = useState<Perspective>("renter");
  const [stage, setStage] = useState<SigningStage>("before");
  const [isParent, setIsParent] = useState(false);
  const [receivesHousingAid, setReceivesHousingAid] = useState(false);
  const [isStudent, setIsStudent] = useState(false);
  const [reviewingForSomeoneElse, setReviewingForSomeoneElse] = useState(false);

  const [progressPhase, setProgressPhase] = useState(0);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const allStates = useMemo(() => getAllStates(), []);
  const filteredStates = useMemo(() => {
    const q = stateQuery.trim().toLowerCase();
    if (!q) return allStates;
    return allStates.filter(
      (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q),
    );
  }, [allStates, stateQuery]);

  useEffect(() => {
    setStateError(null);
    setFileError(null);
    window.scrollTo(0, 0);
  }, [step]);

  // When previewing ?step=progress without an active upload, tick through the 4 plain-word steps cleanly
  useEffect(() => {
    if (step !== "progress" || file) return;
    setProgressPhase(0);
    const id = window.setInterval(() => {
      setProgressPhase((prev) => (prev < 3 ? prev + 1 : 3));
    }, 1100);
    return () => window.clearInterval(id);
  }, [step, file]);

  const selectState = (code: string) => {
    const found = getStateByCode(code);
    if (!found) return;
    setStateCode(found.code);
    setStateError(null);
  };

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

  const goNextFromStep1 = () => {
    if (!stateCode) {
      setStateError(t("check_s1_err"));
      return;
    }
    setStateError(null);
    setStep(2);
  };

  const goNextFromStep2 = () => {
    if (!file) {
      setFileError(t("check_s2_err_missing"));
      return;
    }
    setFileError(null);
    setStep(3);
  };

  const startScan = async (useDefaults: boolean) => {
    if (!file || !stateCode) {
      setStep(!stateCode ? 1 : 2);
      return;
    }

    const intake: ScanIntake = {
      state: stateCode,
      stage: useDefaults ? "before" : stage,
      perspective: useDefaults ? "renter" : perspective,
      isParent: useDefaults ? false : isParent,
      receivesHousingAid: useDefaults ? false : receivesHousingAid,
      isStudent: useDefaults ? false : isStudent,
      reviewingForSomeoneElse: useDefaults ? false : reviewingForSomeoneElse,
      language: lang,
    };

    setStep("progress");
    setProgressPhase(0);
    setScanError(null);
    setIsBusy(false);

    const startedAt = performance.now();
    track("scan_started", {
      state: stateCode,
      language: lang,
      perspective: intake.perspective,
      stage: intake.stage,
      mode: getApiMode(),
    });

    try {
      const result = await runScan(file, intake, {
        onProgress: (steps) => {
          const activeIdx = steps.findIndex((s) => s.status === "active");
          const doneCount = steps.filter((s) => s.status === "done").length;
          const idx = activeIdx >= 0 ? activeIdx : doneCount;
          setProgressPhase(Math.min(3, Math.floor(idx / 2)));
        },
      });
      saveScanToSession(intake, result);
      track("scan_completed", {
        state: result.state,
        language: lang,
        perspective: intake.perspective,
        stage: intake.stage,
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
      if (err instanceof ApiError && err.code === "busy") {
        setIsBusy(true);
      } else {
        setScanError(err instanceof ApiError && err.code === "network" ? t("err_network") : t("err_server"));
      }
      setStep(3);
    }
  };

  const stateName = getStateName(stateCode || "CA");
  const numericStep = typeof step === "number" ? step : 3;
  const progressWidth = step === 1 ? "33.3%" : step === 2 ? "66.6%" : "100%";

  const progressLabels = [
    t("check_progress_1"),
    `${t("check_progress_2_prefix")} ${stateName}`,
    t("check_progress_3"),
    t("check_progress_4"),
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      {/* Top progress bar */}
      {step !== "progress" && (
        <div
          data-surface="dark"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] text-[var(--on-dark)]"
        >
          <div className="ctl-container flex items-center justify-between py-3">
            <span className="ctl-label text-[var(--sun)]">
              {numericStep} {t("check_step_of")}
            </span>
            {stateCode && step > 1 && (
              <span className="ctl-label text-[var(--on-dark-2)]">{stateName}</span>
            )}
          </div>
          <div className="h-2 w-full bg-[var(--on-dark-surface)]" aria-hidden="true">
            <div
              className="h-full bg-[var(--sun)] transition-all duration-300"
              style={{ width: progressWidth }}
            />
          </div>
        </div>
      )}

      <main id="main" className="flex flex-1 flex-col" role="main">
        {/* ═══════════════ STEP 1: PICK YOUR STATE (<= 30 words) ═══════════════ */}
        {step === 1 && (
          <section
            aria-labelledby="check-step-heading"
            className="flex-1 bg-[var(--paper)] py-8 sm:py-12"
          >
            <div className="ctl-container mx-auto max-w-4xl">
              <h1 id="check-step-heading" className="ctl-h2 m-0 mb-6 text-[var(--ink)]">
                {t("check_s1_heading")}
              </h1>

              {stateError && (
                <div
                  role="alert"
                  className="mb-4 flex items-center gap-2 rounded-[var(--radius-sm)] border-2 border-[var(--burgundy)] bg-[var(--tint-burgundy)] px-4 py-3 text-[var(--burgundy)]"
                >
                  <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M8 2L14.5 13.5H1.5L8 2Z"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <path d="M8 6.5V9.5M8 11.5V12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                  <span className="ctl-small font-semibold text-[var(--burgundy)]">
                    {stateError}
                  </span>
                </div>
              )}

              {/* Desktop: real interactive map */}
              <div className="hidden md:block">
                <USStateMap
                  selectedState={stateCode || null}
                  onStateClick={selectState}
                />
              </div>

              {/* Phone: searchable list */}
              <div className="md:hidden">
                <Field
                  id="check-state-search"
                  label={t("check_s1_search")}
                  inputProps={{
                    type: "search",
                    value: stateQuery,
                    onChange: (e) => setStateQuery(e.target.value),
                    placeholder: t("check_s1_placeholder"),
                  }}
                />

                <ul className="m-0 mt-4 flex max-h-[360px] list-none flex-col gap-2 overflow-y-auto p-0 pr-1">
                  {filteredStates.map((s) => {
                    const selected = stateCode === s.code;
                    return (
                      <li key={s.code}>
                        <button
                          type="button"
                          onClick={() => selectState(s.code)}
                          aria-pressed={selected}
                          className={
                            selected
                              ? "flex min-h-[48px] w-full items-center justify-between rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--sun)] px-4 text-left font-sans text-[length:var(--text-body)] font-semibold text-[var(--ink)] cursor-pointer"
                              : "flex min-h-[48px] w-full items-center justify-between rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-4 text-left font-sans text-[length:var(--text-body)] font-medium text-[var(--ink)] hover:bg-[var(--tint-sun)] cursor-pointer"
                          }
                        >
                          <span>{s.name}</span>
                          <span className="font-mono text-[length:var(--text-label)] font-bold">
                            {s.code}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="mt-8 flex items-center justify-between gap-3">
                <div>
                  {stateCode && (
                    <span className="inline-flex items-center gap-2 rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--sun)] px-3.5 py-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
                      <span>{stateName}</span>
                      <span className="font-mono text-[length:var(--text-label)] font-bold">
                        {stateCode}
                      </span>
                    </span>
                  )}
                </div>
                <Button variant="primary" size="lg" onClick={goNextFromStep1}>
                  {t("check_next")}
                </Button>
              </div>
            </div>
          </section>
        )}

        {/* ═══════════════ STEP 2: UPLOAD YOUR LEASE (<= 30 words, bold Sun Yellow block) ═══════════════ */}
        {step === 2 && (
          <section
            data-surface="light"
            aria-labelledby="check-step-heading"
            className="flex flex-1 items-center bg-[var(--sun)] py-10 text-[var(--ink)] sm:py-14"
          >
            <div className="ctl-container max-w-xl">
              <h1 id="check-step-heading" className="ctl-h2 m-0 mb-6 text-[var(--ink)]">
                {t("check_s2_heading")}
              </h1>

              <FileDrop
                file={file}
                onFileChange={handleFileChange}
                error={fileError}
                onErrorChange={setFileError}
                hideLabel
              />
              <p className="ctl-small m-0 mt-3 text-[var(--ink-2)]">{t("check_s2_keep")}</p>

              <div className="mt-8 flex items-center justify-between gap-3">
                <Button variant="secondary" size="lg" onClick={() => setStep(1)}>
                  {t("check_back")}
                </Button>
                <Button variant="primary" size="lg" onClick={goNextFromStep2}>
                  {t("check_next")}
                </Button>
              </div>
            </div>
          </section>
        )}

        {/* ═══════════════ STEP 3: OPTIONAL DETAILS (<= 30 words) ═══════════════ */}
        {step === 3 && (
          <section
            aria-labelledby="check-step-heading"
            className="flex flex-1 items-center bg-[var(--paper)] py-8 sm:py-12"
          >
            <div className="ctl-container max-w-xl">
              <h1 id="check-step-heading" className="ctl-h2 m-0 mb-6 text-[var(--ink)]">
                {t("check_s3_heading")}
              </h1>

              {isBusy && (
                <div className="mb-4">
                  <BusyState onRetry={() => setIsBusy(false)} />
                </div>
              )}

              {scanError && (
                <div className="mb-4">
                  <ErrorState message={scanError} onDismiss={() => setScanError(null)} />
                </div>
              )}

              <div className="flex flex-col gap-5">
                <div className="grid grid-cols-2 gap-3" role="group" aria-label={lang === "es" ? "Tu rol" : "Role"}>
                  {(
                    [
                      ["renter", t("check_persp_renter")],
                      ["landlord", t("check_persp_landlord")],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={perspective === val}
                      onClick={() => setPerspective(val)}
                      className={
                        perspective === val
                          ? "min-h-[48px] rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--navy)] px-4 font-sans text-[length:var(--text-body)] font-semibold text-[var(--paper)] shadow-[var(--shadow-control)] cursor-pointer"
                          : "min-h-[48px] rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-4 font-sans text-[length:var(--text-body)] font-medium text-[var(--ink)] cursor-pointer"
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3" role="group" aria-label={lang === "es" ? "Momento" : "Timing"}>
                  {(
                    [
                      ["before", t("check_stage_before")],
                      ["already", t("check_stage_already")],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={stage === val}
                      onClick={() => setStage(val)}
                      className={
                        stage === val
                          ? "min-h-[48px] rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--navy)] px-4 font-sans text-[length:var(--text-body)] font-semibold text-[var(--paper)] shadow-[var(--shadow-control)] cursor-pointer"
                          : "min-h-[48px] rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-4 font-sans text-[length:var(--text-body)] font-medium text-[var(--ink)] cursor-pointer"
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: "chk-parent", checked: isParent, set: setIsParent, label: t("check_opt_parent") },
                    { id: "chk-aid", checked: receivesHousingAid, set: setReceivesHousingAid, label: t("check_opt_aid") },
                    { id: "chk-student", checked: isStudent, set: setIsStudent, label: t("check_opt_student") },
                    { id: "chk-other", checked: reviewingForSomeoneElse, set: setReviewingForSomeoneElse, label: t("check_opt_other") },
                  ].map((item) => (
                    <label
                      key={item.id}
                      htmlFor={item.id}
                      className="flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-3.5 py-2 font-sans text-[length:var(--text-small)] font-medium text-[var(--ink)]"
                    >
                      <input
                        id={item.id}
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => item.set(e.target.checked)}
                        className="h-5 w-5 shrink-0 accent-[var(--action)] cursor-pointer"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                <Button variant="link" onClick={() => setStep(2)}>
                  {t("check_back")}
                </Button>

                <div className="flex items-center gap-3">
                  <Button variant="secondary" size="lg" onClick={() => void startScan(true)}>
                    {t("check_skip")}
                  </Button>
                  <Button variant="primary" size="lg" onClick={() => void startScan(false)}>
                    {t("check_submit")}
                  </Button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ═══════════════ PROGRESS SCREEN (PLAIN WORDS, NO FAKE %) ═══════════════ */}
        {step === "progress" && (
          <section
            data-surface="dark"
            aria-label={t("check_progress_1")}
            className="flex flex-1 items-center bg-[var(--navy)] py-16 text-[var(--on-dark)]"
          >
            <div className="ctl-container max-w-lg">
              <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                {progressLabels[progressPhase]}
              </div>
              {file && (
                <p
                  data-testid="progress-context"
                  className="ctl-label m-0 mb-5 break-all text-[var(--on-dark)] opacity-80"
                >
                  {[file?.name, stateName].filter(Boolean).join(" · ")}
                </p>
              )}

              <ol className="m-0 flex list-none flex-col gap-4 p-0">
                {progressLabels.map((label, idx) => {
                  const isDone = idx < progressPhase;
                  const isActive = idx === progressPhase;
                  return (
                    <li
                      key={label}
                      aria-current={isActive ? "step" : undefined}
                      className={
                        isActive
                          ? "flex items-center gap-4 rounded-[var(--radius-md)] border-2 border-[var(--sun)] bg-[var(--on-dark-surface)] px-5 py-4 transition-colors duration-200 motion-reduce:transition-none"
                          : isDone
                            ? "flex items-center gap-4 rounded-[var(--radius-md)] border-2 border-[var(--sage)] px-5 py-4 opacity-90 transition-colors duration-200 motion-reduce:transition-none"
                            : "flex items-center gap-4 rounded-[var(--radius-md)] border-2 border-[var(--on-dark-border)] px-5 py-4 opacity-55 transition-colors duration-200 motion-reduce:transition-none"
                      }
                    >
                      <span
                        aria-hidden="true"
                        className={
                          isDone
                            ? "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-[var(--ink)] bg-[var(--action)] font-mono text-[length:var(--text-small)] font-bold text-[var(--paper)]"
                            : isActive
                              ? "ctl-step-active-dot flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-[var(--ink)] bg-[var(--sun)] font-mono text-[length:var(--text-small)] font-bold text-[var(--ink)]"
                              : "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-[var(--on-dark-border)] font-mono text-[length:var(--text-small)] font-bold text-[var(--on-dark)]"
                        }
                      >
                        {isDone ? "✓" : idx + 1}
                      </span>
                      <span className="font-display text-[length:var(--text-h3)] text-[var(--on-dark)]">
                        {label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        )}
      </main>
      {/* No site footer here: each step is the only thing on screen. */}
    </div>
  );
}
