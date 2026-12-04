import { useEffect, useMemo, useState } from "react";
import { useRoute } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import { AskPanel, Button, FlagCard, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import {
  fetchReportById,
  getApiMode,
  loadScanFromSession,
  submitFeedback,
  type Perspective,
  type PotentialIssue,
  type ScanIntake,
  type ScanResult,
  type Severity,
  type SigningStage,
} from "@/lib/api";
import { buildMockScanResult } from "@/lib/mock-scan";
import {
  findRuleByCitation,
  findRuleById,
  getStateByCode,
  getStateDisplayName,
} from "@/lib/states";
import { getPlaceCoverage } from "@/lib/coverage";
import { formatRuleDate } from "@/lib/rule-display";
import { track } from "@/lib/analytics";
import { FEATURE_FLAGS } from "@/lib/feature-flags";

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

type FailureView =
  | "clean"
  | "not-a-lease"
  | "wrong-state"
  | "unsupported-place"
  | "error"
  | "unreadable"
  | "slow";

function readFailureParam(): FailureView | null {
  try {
    const v = new URLSearchParams(window.location.search).get("view");
    if (
      v === "clean" ||
      v === "not-a-lease" ||
      v === "wrong-state" ||
      v === "unsupported-place" ||
      v === "error" ||
      v === "unreadable" ||
      v === "slow"
    ) {
      return v;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function readIntakeOverridesFromUrl(): {
  stage?: SigningStage;
  perspective?: Perspective;
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const rawStage = params.get("stage");
    const rawRole = params.get("role");
    const stage: SigningStage | undefined =
      rawStage === "already" || rawStage === "before" ? rawStage : undefined;
    const perspective: Perspective | undefined =
      rawRole === "landlord" || rawRole === "renter" ? rawRole : undefined;
    return { stage, perspective };
  } catch {
    return {};
  }
}

const SEV_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

function ReportStateVisual({ kind }: { kind: FailureView | "empty" }) {
  if (kind === "clean") {
    return (
      <div
        aria-hidden="true"
        className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--forest)]"
      >
        <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
          <circle
            cx="24"
            cy="24"
            r="18"
            fill="var(--sun)"
            stroke="var(--ink)"
            strokeWidth="2.8"
          />
          <path
            d="M15 24.5 L21.5 31 L34 17.5"
            stroke="var(--ink)"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }
  if (kind === "wrong-state") {
    return (
      <div
        aria-hidden="true"
        className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--navy)]"
      >
        <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
          <path
            d="M24 8 C16.8 8 11 13.8 11 21 C11 30.5 24 41 24 41 C24 41 37 30.5 37 21 C37 13.8 31.2 8 24 8 Z"
            fill="var(--sun)"
            stroke="var(--ink)"
            strokeWidth="2.8"
          />
          <circle
            cx="24"
            cy="21"
            r="5"
            fill="var(--paper)"
            stroke="var(--ink)"
            strokeWidth="2.5"
          />
        </svg>
      </div>
    );
  }
  if (kind === "error") {
    return (
      <div
        aria-hidden="true"
        className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--burgundy)]"
      >
        <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
          <path
            d="M24 8 L41 38 H7 Z"
            fill="var(--sun)"
            stroke="var(--ink)"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path
            d="M24 19 V28"
            stroke="var(--ink)"
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <circle cx="24" cy="33.5" r="2.2" fill="var(--ink)" />
        </svg>
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--sun)]"
    >
      <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
        <path
          d="M13 8 H29 L36 15 V40 H13 Z"
          fill="var(--paper)"
          stroke="var(--ink)"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d="M29 8 V15 H36"
          stroke="var(--ink)"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d="M21 23 C21 20.8 27 20.8 27 23.5 C27 25.5 24 25.8 24 28"
          stroke="var(--ink)"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <circle cx="24" cy="33" r="1.8" fill="var(--ink)" />
      </svg>
    </div>
  );
}

export default function Results(
  props: { id?: string; params?: { id?: string } } = {},
) {
  const [, params] = useRoute("/results/:id");
  const routeId = props.id ?? props.params?.id ?? params?.id ?? "demo";
  const isDemo = routeId === "demo";
  const failureView = readFailureParam();
  const urlOverrides = readIntakeOverridesFromUrl();

  const { lang } = useLanguage();
  const t = useT(lang);
  const tEn = useT("en");

  const [{ intake, result, needsLiveFetchId }, setLoaded] = useState<{
    intake: ScanIntake | null;
    result: ScanResult | null;
    needsLiveFetchId?: string;
  }>(() => {
    if (isDemo) {
      const demoIntake: ScanIntake = {
        ...DEFAULT_DEMO_INTAKE,
        stage: urlOverrides.stage ?? DEFAULT_DEMO_INTAKE.stage,
        perspective:
          urlOverrides.perspective ?? DEFAULT_DEMO_INTAKE.perspective,
        language: lang,
      };
      const base = buildMockScanResult(demoIntake, "demo");
      if (failureView === "clean") {
        return {
          intake: demoIntake,
          result: {
            ...base,
            potential_issues: [],
            escalated: false,
            stats: { ...base.stats, potential_issues: 0 },
          },
        };
      }
      return { intake: demoIntake, result: base };
    }
    return loadScanFromSession(routeId);
  });

  const [reportLoading, setReportLoading] = useState(
    () => failureView === "slow" || Boolean(needsLiveFetchId),
  );
  const [reportSlow, setReportSlow] = useState(() => failureView === "slow");
  const [fetchRetryKey, setFetchRetryKey] = useState(0);

  useEffect(() => {
    if (failureView === "slow") {
      setReportLoading(true);
      setReportSlow(true);
      return;
    }
    if (!needsLiveFetchId) {
      setReportLoading(false);
      setReportSlow(false);
      return;
    }
    const controller = new AbortController();
    setReportLoading(true);
    setReportSlow(false);
    const slowTimer = window.setTimeout(() => setReportSlow(true), 4000);

    fetchReportById(needsLiveFetchId, controller.signal)
      .then((fetched) => {
        window.clearTimeout(slowTimer);
        setReportLoading(false);
        setReportSlow(false);
        if (fetched) {
          setLoaded({
            intake: {
              ...DEFAULT_DEMO_INTAKE,
              state: fetched.state,
              stage: urlOverrides.stage ?? "before",
              perspective: urlOverrides.perspective ?? "renter",
              language: lang,
            },
            result: fetched,
          });
        } else {
          setLoaded({ intake: null, result: null });
        }
      })
      .catch(() => {
        window.clearTimeout(slowTimer);
        setReportLoading(false);
        setReportSlow(false);
        setLoaded({ intake: null, result: null });
      });

    return () => {
      window.clearTimeout(slowTimer);
      controller.abort();
    };
  }, [
    needsLiveFetchId,
    failureView,
    fetchRetryKey,
    lang,
    urlOverrides.stage,
    urlOverrides.perspective,
  ]);

  // Rebuild demo sample when language switches
  useEffect(() => {
    if (!isDemo) return;
    const demoIntake: ScanIntake = {
      ...DEFAULT_DEMO_INTAKE,
      stage: urlOverrides.stage ?? DEFAULT_DEMO_INTAKE.stage,
      perspective: urlOverrides.perspective ?? DEFAULT_DEMO_INTAKE.perspective,
      language: lang,
    };
    const base = buildMockScanResult(demoIntake, "demo");
    if (failureView === "clean") {
      setLoaded({
        intake: demoIntake,
        result: {
          ...base,
          potential_issues: [],
          escalated: false,
          stats: { ...base.stats, potential_issues: 0 },
        },
      });
    } else {
      setLoaded({ intake: demoIntake, result: base });
    }
  }, [isDemo, lang, failureView, urlOverrides.stage, urlOverrides.perspective]);

  const [messageCopied, setMessageCopied] = useState(false);
  const [messageDraft, setMessageDraft] = useState("");
  const [rating, setRating] = useState<"up" | "down" | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState("");
  const [includeScan, setIncludeScan] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [reportSending, setReportSending] = useState(false);

  const stateCode = result?.state ?? intake?.state ?? "CA";
  const stage: SigningStage = urlOverrides.stage ?? intake?.stage ?? "before";
  const perspective: Perspective =
    urlOverrides.perspective ?? intake?.perspective ?? "renter";
  const isLandlord = perspective === "landlord";
  const isSigned = stage === "already";

  const stateName = getStateDisplayName(stateCode, lang) || stateCode;
  const stateObj = useMemo(() => getStateByCode(stateCode), [stateCode]);
  const placeHasAuditedData = Boolean(stateObj?.hasAuditedFile);
  const placeCoverage = useMemo(() => getPlaceCoverage(stateCode), [stateCode]);
  const placeCheckedDateRaw = stateObj?.hasAuditedFile
    ? (stateObj.lastChecked ?? placeCoverage.last_checked)
    : placeCoverage.last_checked;
  const placeCheckedDateFormatted = useMemo(() => {
    const raw = placeCheckedDateRaw;
    if (raw) return formatRuleDate(raw, lang) ?? raw;
    return stateObj?.lawCheck ? stateObj.lawCheck.date[lang] : null;
  }, [stateObj, placeCoverage, lang]);

  const printCheckedMeta = placeCheckedDateFormatted
    ? t("results_print_checked_meta")
        .replace("{place}", stateName)
        .replace("{date}", placeCheckedDateFormatted)
    : t("results_print_unchecked_meta").replace("{place}", stateName);

  usePageMeta(
    t("meta_results_title").replace("{place}", stateName),
    t("meta_results_desc"),
    {
      path: isDemo ? "/results/demo" : `/results/${routeId}`,
      lang,
      pageType: "report",
      breadcrumbs: [
        { name: "Check the Lease", path: "/" },
        {
          name: t("results_eyebrow"),
          path: isDemo ? "/results/demo" : `/results/${routeId}`,
        },
      ],
    },
  );

  const sortedIssues = useMemo(() => {
    if (!result) return [];
    return [...result.potential_issues].sort(
      (a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity],
    );
  }, [result]);

  const counts = useMemo(() => {
    const high = sortedIssues.filter((i) => i.severity === "high").length;
    const medium = sortedIssues.filter((i) => i.severity === "medium").length;
    const low = sortedIssues.filter((i) => i.severity === "low").length;
    return {
      flags: sortedIssues.length,
      high,
      medium,
      low,
      missing: result?.stats.missing_protections ?? 0,
      questions: result?.questions.length ?? 0,
    };
  }, [sortedIssues, result]);

  useEffect(() => {
    if (!result) return;
    const eventProps = {
      state: result.state,
      language: lang,
      perspective,
      stage,
      issue_count: counts.flags,
      high_count: counts.high,
      medium_count: counts.medium,
      low_count: counts.low,
      missing_count: counts.missing,
      question_count: counts.questions,
      escalated: result.escalated,
      mode: result.mode,
    };
    track("report_shown", eventProps);
    track("results_viewed", eventProps);
  }, [
    result,
    lang,
    perspective,
    stage,
    counts.flags,
    counts.high,
    counts.medium,
    counts.low,
    counts.missing,
    counts.questions,
  ]);

  const allProts = useMemo(() => {
    if (!result) return [];
    const renterProts = result.missing_protections.renter ?? [];
    const landlordProts = result.missing_protections.landlord ?? [];
    return isLandlord
      ? landlordProts
      : [
          ...renterProts,
          ...landlordProts.filter(
            (p) =>
              p.helps === "both" &&
              !renterProts.some((r) => r.title === p.title),
          ),
        ];
  }, [result, isLandlord]);

  const questions = result?.questions ?? [];

  // Tailor "What to do" strictly by (perspective, stage):
  // - Landlord: check with a lawyer, never draft replacement clauses
  // - Signed + renter: signing does not change the law, get free legal help, never say void/unenforceable
  // - Not signed + renter: ask for the clause to be changed
  const getFindingWhatToDo = (issue: PotentialIssue): string => {
    if (isLandlord) {
      return t("flag_landlord_action");
    }
    if (isSigned) {
      return t("flag_signed_renter_action");
    }
    return issue.what_you_can_do || t("flag_default_renter_action");
  };

  // Tailor editable copy message strictly by (perspective, stage) with place name + checked date from data.
  // Built from a translator + issues so the Spanish page can also offer an English copy.
  const buildCopyMessage = (
    tr: (key: string) => string,
    issues: PotentialIssue[],
    qs: string[],
    place: string,
    checkedDate: string | null,
  ): string => {
    if (isLandlord) {
      const intro = checkedDate
        ? tr("results_msg_landlord_intro_checked").replace("{place}", place).replace("{date}", checkedDate)
        : tr("results_msg_landlord_intro_unchecked").replace("{place}", place);
      const bullets = issues.map((item) => {
        const loc = item.location ? `[${item.location}] ` : "";
        const cit = item.citation ? ` (${item.citation})` : "";
        return `- ${loc}${item.title}${cit}`;
      });
      return [intro, "", ...bullets, "", tr("results_msg_landlord_close")].join("\n");
    }
    const intro = isSigned
      ? checkedDate
        ? tr("results_msg_signed_intro_checked").replace("{place}", place).replace("{date}", checkedDate)
        : tr("results_msg_signed_intro_unchecked").replace("{place}", place)
      : checkedDate
        ? tr("results_msg_intro_checked").replace("{place}", place).replace("{date}", checkedDate)
        : tr("results_msg_intro_unchecked").replace("{place}", place);
    const bullets = qs.map((q) => `- ${q}`);
    return [intro, "", ...bullets, "", tr("results_msg_thanks")].join("\n");
  };

  const defaultCopyMessage = useMemo(
    () => buildCopyMessage(t as (key: string) => string, sortedIssues, questions, stateName, placeCheckedDateFormatted),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isLandlord, isSigned, sortedIssues, questions, lang, stateName, placeCheckedDateFormatted, t],
  );

  // English copy for the Spanish page. Only offered when an English version of the
  // report exists (the sample report); live reports are read in one language.
  const englishCopyMessage = useMemo(() => {
    if (lang !== "es" || !isDemo || !intake || failureView) return null;
    const enResult = buildMockScanResult({ ...intake, language: "en" }, "demo");
    const enIssues = [...enResult.potential_issues].sort(
      (a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity],
    );
    const enDate = placeCheckedDateRaw ? (formatRuleDate(placeCheckedDateRaw, "en") ?? placeCheckedDateRaw) : null;
    return buildCopyMessage(tEn as (key: string) => string, enIssues, enResult.questions ?? [], getStateDisplayName(stateCode, "en") || stateCode, enDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, isDemo, intake, failureView, isLandlord, isSigned, stateCode]);

  useEffect(() => {
    setMessageDraft(defaultCopyMessage);
  }, [defaultCopyMessage]);

  // Designed empty & failure states (?view=clean | not-a-lease | wrong-state | error | unreadable)
  if (failureView && failureView !== "slow") {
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
        bg: "bg-[var(--sun)] text-[var(--ink)]",
        surface: "light" as const,
        title: t("results_not_lease_title"),
        body: t("results_not_lease_body"),
        cta: t("results_not_lease_cta"),
        href: "/check",
        isAlert: true,
      },
      "wrong-state": {
        bg: "bg-[var(--navy)] text-[var(--on-dark)]",
        surface: "dark" as const,
        title: t("results_wrong_state_title"),
        body: t("results_wrong_state_body"),
        cta: t("results_wrong_state_cta"),
        href: "/check",
        isAlert: true,
      },
      "unsupported-place": {
        bg: "bg-[var(--navy)] text-[var(--on-dark)]",
        surface: "dark" as const,
        title: t("results_unsupported_place_title"),
        body: t("results_unsupported_place_body"),
        cta: t("results_wrong_state_cta"),
        href: "/check",
        isAlert: true,
      },
      error: {
        bg: "bg-[var(--burgundy)] text-[var(--on-dark)]",
        surface: "dark" as const,
        title: t("state_error_title"),
        body: t("results_error_body"),
        cta: t("state_retry"),
        href: "/check",
        isAlert: true,
      },
      unreadable: {
        bg: "bg-[var(--clay)] text-[var(--ink)]",
        surface: "light" as const,
        title: t("results_unreadable_title"),
        body: t("results_unreadable_body"),
        cta: t("results_not_lease_cta"),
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
          <div className="ctl-container ctl-measure">
            <div
              data-surface="light"
              role={stateConfig.isAlert ? "alert" : "status"}
              className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-8 text-[var(--ink)] sm:p-10"
            >
              <ReportStateVisual kind={failureView} />
              <h1 className="ctl-h2 m-0 mb-3 text-[var(--ink)]">
                {stateConfig.title}
              </h1>
              <p className="ctl-lead m-0 mb-7 max-w-md text-[var(--ink-2)]">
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

  if (reportLoading || failureView === "slow") {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        <SkipLink />
        <Nav />
        <main
          id="main"
          className="flex flex-1 items-center justify-center bg-[var(--paper-2)] py-16"
          role="main"
        >
          <div className="ctl-container ctl-measure">
            <div
              role="status"
              aria-live="polite"
              data-testid="report-slow-state"
              className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-8 text-[var(--ink)] sm:p-10"
            >
              <h1 className="ctl-h2 m-0 mb-3 text-[var(--ink)]">
                {t("results_loading_title")}
              </h1>
              <p className="ctl-lead m-0 mb-7 max-w-md text-[var(--ink-2)]">
                {reportSlow || failureView === "slow"
                  ? t("results_slow_body")
                  : t("check_progress_wait")}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => setFetchRetryKey((n) => n + 1)}
                >
                  {t("state_retry")}
                </Button>
                <Button href="/check" variant="secondary" size="md">
                  {t("nav_check_lease")}
                </Button>
              </div>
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
        <main
          id="main"
          className="flex flex-1 items-center justify-center bg-[var(--paper-2)] py-16"
          role="main"
        >
          <div className="ctl-container ctl-measure">
            <div className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-8 text-[var(--ink)] sm:p-10">
              <ReportStateVisual kind="empty" />
              <h1 className="ctl-h2 m-0 mb-3 text-[var(--ink)]">
                {t("results_empty_title")}
              </h1>
              <p className="ctl-lead m-0 mb-7 max-w-md text-[var(--ink-2)]">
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

  // (a) Verdict: ONE clear sentence + semantic colour band + one counts line
  const verdictSentence =
    counts.flags === 0
      ? t("results_clean_title")
      : counts.high > 0
        ? lang === "es"
          ? `Encontramos ${counts.flags} ${counts.flags === 1 ? "cosa" : "cosas"} por revisar, incluidas ${counts.high} de riesgo alto.`
          : `We found ${counts.flags} ${counts.flags === 1 ? "thing" : "things"} to check, including ${counts.high} high risk.`
        : lang === "es"
          ? `Encontramos ${counts.flags} ${counts.flags === 1 ? "cosa" : "cosas"} por revisar en tu contrato.`
          : `We found ${counts.flags} ${counts.flags === 1 ? "thing" : "things"} to check in your lease.`;

  const countItems = [
    counts.high > 0
      ? {
          key: "high",
          label: `${counts.high} ${t("results_count_high")}`,
          dotClass: "bg-[var(--risk-high)]",
        }
      : null,
    counts.medium > 0
      ? {
          key: "medium",
          label: `${counts.medium} ${t("results_count_medium")}`,
          dotClass: "bg-[var(--risk-medium)]",
        }
      : null,
    counts.low > 0
      ? {
          key: "low",
          label: `${counts.low} ${t("results_count_low")}`,
          dotClass: "bg-[var(--risk-low)]",
        }
      : null,
  ].filter((item): item is { key: string; label: string; dotClass: string } =>
    Boolean(item),
  );

  const headerMetaLine =
    isDemo && !placeHasAuditedData
      ? `${stateName} · ${t("results_demo_badge")}`
      : printCheckedMeta;

  const hasUnconfirmed = sortedIssues.some((issue) => {
    const status =
      issue.verification_status ??
      (issue.rule_ids[0]
        ? result.rule_verifications?.[issue.rule_ids[0]]
        : undefined);
    return status === "unverified" || !placeHasAuditedData;
  });

  const [englishCopied, setEnglishCopied] = useState(false);
  const handleCopyEnglish = async () => {
    if (!englishCopyMessage) return;
    try {
      await navigator.clipboard.writeText(englishCopyMessage);
      setEnglishCopied(true);
      setTimeout(() => setEnglishCopied(false), 2500);
    } catch {
      /* ignore */
    }
    track("exported_or_copied", { state: stateCode, language: lang, action: "copy_message_english" });
  };

  const handleCopyMessage = async () => {
    const text = messageDraft.trim() || defaultCopyMessage;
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
    track("copy_message_used", {
      state: stateCode,
      language: lang,
      perspective,
      stage,
    });
    track("exported_or_copied", {
      state: stateCode,
      language: lang,
      action: "copy_message",
    });
  };

  const handlePrint = () => {
    track("exported_or_copied", {
      state: stateCode,
      language: lang,
      action: "print",
    });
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

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* (1) HEADER BAND: always brand forest green, cream text, no maroon, no warning box */}
        <section
          aria-labelledby="results-heading"
          data-surface="dark"
          data-testid="results-verdict-band"
          data-verdict-tone="forest"
          className="border-b border-[var(--ink)] bg-[var(--forest)] py-8 text-[var(--on-dark)] sm:py-14"
        >
          <div className="mx-auto w-full max-w-[760px] px-4 sm:px-6">
            <p
              data-testid="report-print-meta"
              className="ctl-small m-0 mb-2.5 font-medium text-[var(--on-dark-2)] sm:mb-3"
            >
              {headerMetaLine}
            </p>
            <h1
              id="results-heading"
              className="ctl-display m-0 text-[34px] leading-[1.06] text-[var(--on-dark)] sm:text-[length:var(--text-display)] sm:leading-[var(--leading-display)]"
            >
              {verdictSentence}
            </h1>
            {countItems.length > 0 && (
              <p
                data-testid="results-counts-line"
                className="ctl-lead m-0 mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-[var(--on-dark)]"
              >
                {countItems.map((item, idx) => (
                  <span
                    key={item.key}
                    className="inline-flex items-center gap-2"
                  >
                    {idx > 0 && (
                      <span
                        aria-hidden="true"
                        className="text-[var(--on-dark-muted)]"
                      >
                        ·
                      </span>
                    )}
                    <span
                      aria-hidden="true"
                      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-[var(--paper)]/55 ${item.dotClass}`}
                    />
                    <span>{item.label}</span>
                  </span>
                ))}
              </p>
            )}
            <p
              data-testid="results-may-miss"
              className="ctl-body m-0 mt-4 text-[var(--on-dark)]"
            >
              {t("results_may_miss")}
            </p>
            <p className="ctl-small m-0 mt-2 text-[var(--on-dark-2)]">
              {t("notice_title")}
            </p>

            {/* Plain cream warning text directly in the forest band, NO box */}
            {hasUnconfirmed && (
              <div
                role="note"
                data-testid="report-unconfirmed-banner"
                className="mt-5 border-t border-[var(--on-dark-border)] pt-4 text-[var(--on-dark)]"
              >
                <p className="ctl-body m-0 text-[var(--on-dark)]">
                  {t("results_unconfirmed_banner").replace(
                    "{place}",
                    stateName,
                  )}
                </p>
                <p className="m-0 mt-1">
                  <a
                    href={`/states/${stateCode.toLowerCase()}#legalaid-heading`}
                    className="ctl-body inline-flex min-h-[44px] items-center font-semibold text-[var(--on-dark)] underline underline-offset-4 hover:text-[var(--sun)]"
                  >
                    {t("flag_get_help_link")}
                  </a>
                </p>
              </div>
            )}
          </div>
        </section>

        {/* (2) READING WIDTH: centred max-w-[760px] printed report body */}
        <div className="mx-auto w-full max-w-[760px] px-4 py-12 sm:px-6 sm:py-16">
          <div className="flex flex-col gap-14 sm:gap-16">
            {/* (3) AT A GLANCE: no card, no shadow; 3-col desktop / 2-col phone between two 1px ink rules */}
            {result.key_terms.length > 0 && (
              <section id="section-terms" aria-labelledby="terms-heading">
                <h2
                  id="terms-heading"
                  className="ctl-h2 m-0 mb-5 text-[var(--ink)]"
                >
                  {t("results_section_terms")}
                </h2>
                <dl
                  data-testid="results-glance-list"
                  className="m-0 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-[var(--ink)] py-5 sm:grid-cols-3"
                >
                  {result.key_terms.map((term, idx) => (
                    <div key={`${term.label}-${idx}`} className="min-w-0">
                      <dt className="font-sans text-[13px] font-bold text-[var(--ink-2)]">
                        {term.label.charAt(0) +
                          term.label.slice(1).toLowerCase()}
                      </dt>
                      <dd className="ctl-h3 m-0 mt-1 text-[var(--ink)]">
                        {term.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {/* (4) FINDINGS: no cards, no shadows, no tints; 48px space and 1px rule between findings */}
            <section id="section-flags" aria-labelledby="flags-heading">
              <h2
                id="flags-heading"
                className="ctl-h2 m-0 mb-6 text-[var(--ink)]"
              >
                {t("results_section_flags")} ({counts.flags})
              </h2>

              {sortedIssues.length === 0 ? (
                <div className="border-y border-[var(--ink)] py-6">
                  <h3 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">
                    {t("results_clean_title")}
                  </h3>
                  <p className="ctl-body m-0 text-[var(--ink-2)]">
                    {t("results_clean_body")}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--ink)]/25">
                  {sortedIssues.map((issue) => {
                    const matchedRule =
                      findRuleById(issue.rule_ids[0]) ??
                      (issue.citation
                        ? findRuleByCitation(stateCode, issue.citation)
                        : null);
                    const effectiveVerification = !placeHasAuditedData
                      ? "unverified"
                      : (issue.verification_status ??
                        (issue.rule_ids[0]
                          ? result.rule_verifications?.[issue.rule_ids[0]]
                          : undefined));
                    return (
                      <div
                        key={issue.id}
                        className="py-12 first:pt-2 last:pb-0"
                      >
                        <FlagCard
                          severity={issue.severity}
                          title={issue.title}
                          explanation={issue.explanation}
                          whatYouCanDo={getFindingWhatToDo(issue)}
                          quote={issue.original_quote}
                          quoteLang={lang === "es" ? "en" : undefined}
                          matchedPhrase={issue.matched_phrase}
                          location={issue.location}
                          cost={issue.cost}
                          citation={issue.citation}
                          rule={matchedRule}
                          stateCode={stateCode}
                          confidence={issue.confidence}
                          verificationStatus={effectiveVerification}
                          showPerCardUnverifiedNote={false}
                          showLegalHelpLink={Boolean(
                            stateCode &&
                            !isLandlord &&
                            (issue.escalated || isSigned),
                          )}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* (5) MISSING FROM THE LEASE: plain list with thin 1px rules (no bottom border to avoid double rule above Next steps) */}
            {allProts.length > 0 && (
              <section id="section-missing" aria-labelledby="missing-heading">
                <h2
                  id="missing-heading"
                  className="ctl-h2 m-0 mb-5 text-[var(--ink)]"
                >
                  {t("results_section_missing")} ({allProts.length})
                </h2>
                <ul className="m-0 list-none divide-y divide-[var(--ink)]/20 border-t border-[var(--ink)] p-0">
                  {allProts.map((item, idx) => (
                    <li key={idx} className="ctl-print-break-avoid py-4">
                      <h3 className="m-0 mb-1 font-display text-[20px] font-medium leading-snug text-[var(--ink)]">
                        {item.title}
                      </h3>
                      <p className="ctl-body m-0 text-[var(--ink-2)]">
                        {item.explanation}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Optional Parent notes: plain ruled list */}
            {result.parent_considerations &&
              result.parent_considerations.length > 0 && (
                <section aria-labelledby="parents-heading">
                  <h2
                    id="parents-heading"
                    className="ctl-h2 m-0 mb-5 text-[var(--ink)]"
                  >
                    {t("results_section_parents")}
                  </h2>
                  <ul className="m-0 list-none divide-y divide-[var(--ink)]/20 border-t border-[var(--ink)] p-0">
                    {result.parent_considerations.map((item, idx) => (
                      <li key={idx} className="py-4">
                        <h3 className="m-0 mb-1 font-display text-[20px] font-medium leading-snug text-[var(--ink)]">
                          {item.title}
                        </h3>
                        <p className="ctl-body m-0 text-[var(--ink-2)]">
                          {item.explanation}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

            {/* (6) NEXT STEPS: 1px rule above, simple 1px textarea, ONE forest primary hard-shadow button, secondary text buttons */}
            <section
              id="section-actions"
              aria-labelledby="actions-heading"
              className="border-t border-[var(--ink)] pt-10 ctl-no-print"
            >
              <h2
                id="actions-heading"
                className="ctl-h2 m-0 mb-5 text-[var(--ink)]"
              >
                {t("results_actions_heading")}
              </h2>

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="landlord-message-draft"
                  className="font-sans text-[13px] font-bold text-[var(--ink)]"
                >
                  {isLandlord
                    ? t("results_msg_landlord_edit_label")
                    : t("results_msg_edit_label")}
                </label>
                <textarea
                  id="landlord-message-draft"
                  rows={7}
                  value={messageDraft}
                  onChange={(e) => setMessageDraft(e.target.value)}
                  className="min-h-[160px] w-full resize-y rounded-[4px] border border-[var(--ink)] bg-white px-3.5 py-3 font-sans text-[length:var(--text-body)] leading-relaxed text-[var(--ink)]"
                />
              </div>

              {/* Primary forest button carries the ONLY hard shadow on this page; Save as PDF & Check another lease are text buttons */}
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => void handleCopyMessage()}
                >
                  {messageCopied
                    ? t("results_copied")
                    : isLandlord
                      ? t("results_msg_landlord_cta")
                      : t("results_msg_cta")}
                </Button>

                {englishCopyMessage && (
                  <button
                    type="button"
                    data-testid="results-copy-english"
                    onClick={() => void handleCopyEnglish()}
                    className="inline-flex min-h-[44px] items-center border-0 bg-transparent p-0 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] underline underline-offset-4 hover:text-[var(--forest)] cursor-pointer"
                  >
                    {englishCopied ? t("results_copied") : t("results_copy_english")}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex min-h-[44px] items-center border-0 bg-transparent p-0 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] underline underline-offset-4 hover:text-[var(--forest)] cursor-pointer"
                >
                  {t("results_print")}
                </button>

                <a
                  href="/check"
                  className="inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] underline underline-offset-4 hover:text-[var(--forest)]"
                >
                  {isDemo
                    ? t("results_check_mine")
                    : t("results_check_another")}
                </a>
              </div>

              <p className="ctl-small m-0 mt-4 text-[var(--ink-2)]">
                {t("home_quiet")}
              </p>

              {/* Flagged-off slot for future "Email me a private link" box (renders nothing when OFF) */}
              {FEATURE_FLAGS.emailPrivateLink ? (
                <div data-testid="email-private-link-slot" className="mt-6" />
              ) : null}
            </section>

            {/* Ask block stays behind liveAsk flag until live answers exist */}
            {FEATURE_FLAGS.liveAsk && getApiMode() === "live" ? (
              <section
                id="section-ask"
                aria-label={t("results_ask_heading")}
                className="ctl-no-print"
              >
                <AskPanel
                  stateCode={stateCode}
                  stateName={stateName}
                  scanId={result.id}
                  heading={t("results_ask_heading")}
                />
              </section>
            ) : null}

            {/* Feedback: plain ruled footer row, no hard shadows */}
            {/* Feedback is hidden on the sample report; it only makes sense on a real one. */}
            {!isDemo && (
              <section
                aria-label={lang === "es" ? "Comentarios" : "Feedback"}
                className="border-t border-[var(--ink)]/20 pt-8 ctl-no-print"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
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
                            ? "min-h-[44px] rounded-[4px] border border-[var(--ink)] bg-[var(--ink)] px-4 font-sans text-[length:var(--text-small)] font-semibold text-[var(--paper)] cursor-pointer"
                            : "min-h-[44px] rounded-[4px] border border-[var(--ink)]/40 bg-transparent px-4 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] hover:border-[var(--ink)] cursor-pointer"
                        }
                      >
                        {val === "up" ? (lang === "es" ? "Sí" : "Yes") : "No"}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setReportOpen((v) => !v);
                      setReportSent(false);
                    }}
                    aria-expanded={reportOpen}
                    className="inline-flex min-h-[44px] items-center border-0 bg-transparent p-0 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink-2)] underline underline-offset-4 hover:text-[var(--ink)] cursor-pointer"
                  >
                    {t("results_report_wrong")}
                  </button>
                </div>

                {reportOpen && (
                  <div className="mt-5 border-t border-[var(--ink)]/20 pt-5">
                    <h2 className="ctl-h3 m-0 mb-3 text-[var(--ink)]">
                      {t("results_report_heading")}
                    </h2>
                    {reportSent ? (
                      <p
                        role="status"
                        className="ctl-body m-0 font-semibold text-[var(--action)]"
                      >
                        {t("results_report_sent")}
                      </p>
                    ) : (
                      <form
                        onSubmit={handleWrongResultSubmit}
                        className="flex flex-col gap-4"
                      >
                        <div className="flex flex-col gap-1.5">
                          <label
                            htmlFor="wrong-result-note"
                            className="font-sans text-[13px] font-bold text-[var(--ink)]"
                          >
                            {t("results_report_note_label")}
                          </label>
                          <textarea
                            id="wrong-result-note"
                            rows={3}
                            value={reportNote}
                            onChange={(e) => setReportNote(e.target.value)}
                            className="min-h-[96px] w-full resize-y rounded-[4px] border border-[var(--ink)] bg-white px-3.5 py-2.5 font-sans text-[length:var(--text-body)] text-[var(--ink)]"
                          />
                        </div>
                        <label
                          htmlFor="include-scan-check"
                          className="flex min-h-[44px] cursor-pointer items-center gap-3 font-sans text-[length:var(--text-small)] text-[var(--ink)]"
                        >
                          <input
                            id="include-scan-check"
                            type="checkbox"
                            checked={includeScan}
                            onChange={(e) => setIncludeScan(e.target.checked)}
                            className="h-5 w-5 accent-[var(--forest)]"
                          />
                          <span>{t("results_report_include")}</span>
                        </label>
                        <div className="flex items-center gap-5">
                          <button
                            type="submit"
                            disabled={reportSending}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-pill)] border border-[var(--ink)] bg-[var(--forest)] px-5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--paper)] hover:bg-[var(--action)] disabled:opacity-50 cursor-pointer"
                          >
                            {t("results_report_submit")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setReportOpen(false)}
                            className="inline-flex min-h-[44px] items-center border-0 bg-transparent p-0 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] underline underline-offset-4 cursor-pointer"
                          >
                            {lang === "es" ? "Cancelar" : "Cancel"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
