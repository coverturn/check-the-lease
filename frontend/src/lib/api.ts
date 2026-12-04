import { buildMockScanResult } from "@/lib/mock-scan";
import { getStateByCode } from "@/lib/states";

export type Severity = "high" | "medium" | "low";
export type Confidence = "high" | "medium" | "low";
export type VerificationStatus = "verified" | "unverified" | "corrected" | "superseded";
export type Perspective = "renter" | "landlord" | "both";
export type SigningStage = "before" | "already";

export const PIPELINE_STEP_IDS = [
  "ingest",
  "plan",
  "extract",
  "analyse",
  "self_check",
  "score",
  "escalate",
  "output",
] as const;

export type PipelineStepId = (typeof PIPELINE_STEP_IDS)[number];
export type StepStatus = "pending" | "active" | "done" | "error";

export interface PipelineStepState {
  id: PipelineStepId;
  status: StepStatus;
  detail?: string;
}

export interface ScanIntake {
  state: string;
  stage: SigningStage;
  perspective: Perspective;
  isParent: boolean;
  receivesHousingAid: boolean;
  isStudent: boolean;
  reviewingForSomeoneElse: boolean;
  language: "en" | "es";
}

export interface KeyTerm {
  label: string;
  value: string;
  original_quote?: string;
}

export interface PotentialIssue {
  id: string;
  severity: Severity;
  confidence: Confidence;
  escalated: boolean;
  rule_ids: string[];
  verification_status?: VerificationStatus;
  title: string;
  what_this_means?: string;
  what_you_can_do?: string;
  explanation: string;
  citation?: string;
  original_quote?: string;
  matched_phrase?: string;
  /** Optional location in the lease, e.g. "Section 4". Rendered only when present. */
  location?: string;
  /** Optional plain description of what this issue could cost. Rendered only when present. */
  cost?: string;
}

export interface MissingProtection {
  title: string;
  explanation: string;
  helps: "renter" | "landlord" | "both";
}

export interface ParentConsideration {
  title: string;
  explanation: string;
}

export interface ScanResult {
  id: string;
  state: string;
  mode: "mock" | "live";
  summary: string;
  confidence: Confidence;
  escalated: boolean;
  rule_ids: string[];
  rule_verifications?: Record<string, VerificationStatus>;
  scan_warnings: string[];
  key_terms: KeyTerm[];
  potential_issues: PotentialIssue[];
  missing_protections: {
    renter: MissingProtection[];
    landlord: MissingProtection[];
  };
  parent_considerations?: ParentConsideration[];
  questions: string[];
  stats: {
    potential_issues: number;
    missing_protections: number;
    questions: number;
  };
  lease_excerpt?: string;
}

export interface AskRequest {
  state: string;
  question: string;
  scanId?: string;
  language?: "en" | "es";
}

export interface AskResponse {
  answer: string;
  citations: { citation: string; ruleText: string }[];
  grounded: boolean;
}

export interface FeedbackRequest {
  scanId: string;
  kind: "rating" | "wrong_result";
  rating?: "up" | "down";
  issueTitle?: string;
  comment?: string;
  includeScan?: boolean;
}

export interface FeedbackResponse {
  ok: boolean;
}

export class ApiError extends Error {
  status: number;
  code: "busy" | "invalid" | "network" | "server" | "aborted";

  constructor(
    message: string,
    status: number,
    code: "busy" | "invalid" | "network" | "server" | "aborted",
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function getApiMode(): "mock" | "live" {
  const mode = (import.meta.env.VITE_API_MODE as string | undefined) ?? "mock";
  return mode === "live" || mode === "real" ? "live" : "mock";
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new ApiError("Scan cancelled.", 0, "aborted"));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ApiError("Scan cancelled.", 0, "aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function createInitialSteps(): PipelineStepState[] {
  return PIPELINE_STEP_IDS.map((id) => ({ id, status: "pending" }));
}

export async function runScan(
  file: File,
  intake: ScanIntake,
  options?: {
    onProgress?: (steps: PipelineStepState[]) => void;
    stepDelayMs?: number;
    signal?: AbortSignal;
  },
): Promise<ScanResult> {
  const mode = getApiMode();
  const stepDelay = options?.stepDelayMs ?? 190;
  const signal = options?.signal;

  if (signal?.aborted) {
    throw new ApiError("Scan cancelled.", 0, "aborted");
  }

  if (mode === "mock") {
    const steps = createInitialSteps();
    for (let i = 0; i < steps.length; i++) {
      steps[i] = { ...steps[i], status: "active" };
      options?.onProgress?.([...steps]);
      await delay(stepDelay, signal);
      steps[i] = { ...steps[i], status: "done" };
      options?.onProgress?.([...steps]);
    }
    const stateTag = (intake.state || "CA").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    const langTag = intake.language === "es" ? "es" : "en";
    const scanId = `scan-${stateTag}-${langTag}-${Math.random().toString(36).slice(2, 10)}`;
    return buildMockScanResult(intake, scanId);
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("intake", JSON.stringify(intake));

  let response: Response;
  try {
    response = await fetch("/api/v1/scans", {
      method: "POST",
      body: formData,
      signal,
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
      throw new ApiError("Scan cancelled.", 0, "aborted");
    }
    throw new ApiError("We could not connect. Check your internet and try again.", 0, "network");
  }

  if (response.status === 429) {
    throw new ApiError("We are busy. Try again in a minute.", 429, "busy");
  }

  if (!response.ok) {
    throw new ApiError("We could not finish your check. Try again.", response.status, response.status >= 500 ? "server" : "invalid");
  }

  const raw = (await response.json()) as Record<string, unknown>;
  if (raw.refused === true) {
    throw new ApiError(
      typeof raw.refusal_reason === "string" && raw.refusal_reason.trim()
        ? raw.refusal_reason
        : "This does not look like a lease. Try another file.",
      422,
      "invalid",
    );
  }
  const data = normalizeLiveScan(raw, intake);
  const doneSteps: PipelineStepState[] = PIPELINE_STEP_IDS.map((id) => ({ id, status: "done" }));
  options?.onProgress?.(doneSteps);
  return data;
}

function confidenceLabel(value: unknown, label?: unknown): Confidence {
  if (label === "high" || label === "medium" || label === "low") return label;
  if (value === "high" || value === "medium" || value === "low") return value;
  if (typeof value === "number") return value >= 0.75 ? "high" : value >= 0.5 ? "medium" : "low";
  return "low";
}

function verificationFrom(value: unknown): VerificationStatus | undefined {
  if (value === "verified" || value === "confirmed") return "verified";
  if (value === "unverified" || value === "not_confirmed") return "unverified";
  if (value === "corrected" || value === "superseded") return value;
  return undefined;
}

/**
 * The engine returns its own result shape (no id or state, numeric confidence,
 * `warnings`, `rule_verification`). Map it onto the shape the report page reads.
 */
export function normalizeLiveScan(raw: Record<string, unknown>, intake: ScanIntake): ScanResult {
  const stateTag = (intake.state || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  const langTag = intake.language === "es" ? "es" : "en";
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const issuesRaw = Array.isArray(raw.potential_issues) ? (raw.potential_issues as Record<string, unknown>[]) : [];
  const potential_issues: PotentialIssue[] = issuesRaw.map((it, i) => {
    const ruleId = typeof it.rule_id === "string" ? it.rule_id : undefined;
    const existingIds = Array.isArray(it.rule_ids) ? (it.rule_ids as string[]) : undefined;
    return {
      ...(it as unknown as PotentialIssue),
      id: typeof it.id === "string" && it.id ? it.id : `${ruleId ?? "issue"}-${i + 1}`,
      severity: it.severity === "high" || it.severity === "low" ? it.severity : "medium",
      confidence: confidenceLabel(it.confidence, it.confidence_label),
      escalated: Boolean(it.escalated),
      rule_ids: existingIds ?? (ruleId ? [ruleId] : []),
      verification_status:
        verificationFrom(it.verification_status) ?? verificationFrom(it.rule_verification),
      title: String(it.title ?? ""),
      explanation: String(it.explanation ?? ""),
      citation: typeof it.citation === "string" ? it.citation : undefined,
      original_quote: typeof it.original_quote === "string" ? it.original_quote : undefined,
    };
  });
  const mp = (raw.missing_protections ?? {}) as Partial<ScanResult["missing_protections"]>;
  const questions = Array.isArray(raw.questions) ? (raw.questions as string[]) : [];
  const missing_protections = {
    renter: Array.isArray(mp.renter) ? mp.renter : [],
    landlord: Array.isArray(mp.landlord) ? mp.landlord : [],
  };
  return {
    ...(raw as unknown as ScanResult),
    id: typeof raw.id === "string" && raw.id ? raw.id : `scan-${stateTag}-${langTag}-${rand}`,
    state: typeof raw.state === "string" && raw.state ? raw.state : intake.state,
    mode: "live",
    summary: String(raw.summary ?? ""),
    confidence: confidenceLabel(raw.confidence),
    escalated: Boolean(raw.escalated),
    rule_ids: Array.isArray(raw.rule_ids) ? (raw.rule_ids as string[]) : [],
    scan_warnings: Array.isArray(raw.scan_warnings)
      ? (raw.scan_warnings as string[])
      : Array.isArray(raw.warnings)
        ? (raw.warnings as string[])
        : [],
    key_terms: Array.isArray(raw.key_terms) ? (raw.key_terms as KeyTerm[]) : [],
    potential_issues,
    missing_protections,
    questions,
    stats: {
      potential_issues: potential_issues.length,
      missing_protections: missing_protections.renter.length + missing_protections.landlord.length,
      questions: questions.length,
    },
  };
}

export async function askQuestion(req: AskRequest): Promise<AskResponse> {
  const mode = getApiMode();

  if (mode === "mock") {
    await delay(260);
    const state = getStateByCode(req.state);
    const isEs = req.language === "es";

    if (!state) {
      return {
        answer: isEs
          ? "No encontramos reglas para ese estado en nuestro conjunto actual."
          : "We do not have rules for that state yet.",
        citations: [],
        grounded: false,
      };
    }

    const tokens = req.question
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2);

    const scored = state.rights
      .map((rule) => {
        const hay = `${rule.text} ${rule.citation ?? ""}`.toLowerCase();
        const hits = tokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
        return { rule, hits };
      })
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 3);

    if (scored.length === 0) {
      return {
        answer: isEs
          ? `No tenemos una regla sobre eso en ${state.name}. La ayuda legal gratis te puede ayudar.`
          : `We have no rule on file for that in ${state.name}. Free legal aid can help.`,
        citations: [],
        grounded: false,
      };
    }

    const citations = scored
      .filter((s) => Boolean(s.rule.citation))
      .map((s) => ({ citation: s.rule.citation!, ruleText: s.rule.text }));

    const bullets = scored.map((s) => s.rule.text).join(" ");
    const prefix = isEs
      ? `Según las reglas de ${state.name} que tenemos registradas: `
      : `Based on the ${state.name} rules on file: `;

    return {
      answer: `${prefix}${bullets}`,
      citations,
      grounded: true,
    };
  }

  let response: Response;
  try {
    response = await fetch("/api/v1/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  } catch {
    throw new ApiError("We could not connect. Try again.", 0, "network");
  }

  if (response.status === 429) {
    throw new ApiError("We are busy. Try again in a minute.", 429, "busy");
  }

  if (!response.ok) {
    throw new ApiError("We could not answer that. Try again.", response.status, "server");
  }

  return (await response.json()) as AskResponse;
}

export async function submitFeedback(req: FeedbackRequest): Promise<FeedbackResponse> {
  const mode = getApiMode();

  if (mode === "mock") {
    await delay(180);
    return { ok: true };
  }

  let response: Response;
  try {
    response = await fetch("/api/v1/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  } catch {
    throw new ApiError("Your note did not send. Try again.", 0, "network");
  }

  if (!response.ok) {
    throw new ApiError("Your note did not send. Try again.", response.status, "server");
  }

  return (await response.json()) as FeedbackResponse;
}

export const SESSION_KEYS = {
  reportId: "ctl-report-id",
  preselectState: "ctl-preselect-state",
} as const;

const memoryReports = new Map<string, { intake: ScanIntake; result: ScanResult }>();

const MOCK_REPORT_ID_RE = /^scan-([A-Z][A-Z0-9]{1,3})-(en|es)-[a-z0-9]+$/;

/**
 * Keep the report in memory for SPA navigation and store ONLY the report ID in sessionStorage.
 * Never writes lease text, quotes, findings, or intake free text to browser storage.
 */
export function saveScanToSession(intake: ScanIntake, result: ScanResult): void {
  memoryReports.set(result.id, { intake, result });
  try {
    sessionStorage.setItem(SESSION_KEYS.reportId, result.id);
    // Clean up any legacy keys so lease text is never left behind in storage
    sessionStorage.removeItem("ctl-intake");
    sessionStorage.removeItem("ctl-scan-result");
  } catch {
    /* sessionStorage unavailable */
  }
}

export function getStoredReportId(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEYS.reportId);
  } catch {
    return null;
  }
}

export function loadScanFromSession(
  routeId?: string,
): { intake: ScanIntake | null; result: ScanResult | null; needsLiveFetchId?: string } {
  const targetId = routeId || getStoredReportId() || "";
  if (targetId && memoryReports.has(targetId)) {
    return memoryReports.get(targetId)!;
  }

  const storedId = getStoredReportId();
  if (!storedId || (routeId && storedId !== routeId)) {
    return { intake: null, result: null };
  }

  // Mock report ID carries only non-sensitive place + language tags; rebuild without stored lease text
  const mockMatch = storedId.match(MOCK_REPORT_ID_RE);
  if (mockMatch) {
    const [, state, lang] = mockMatch;
    const restoredIntake: ScanIntake = {
      state,
      stage: "before",
      perspective: "renter",
      isParent: false,
      receivesHousingAid: false,
      isStudent: false,
      reviewingForSomeoneElse: false,
      language: lang === "es" ? "es" : "en",
    };
    return {
      intake: restoredIntake,
      result: buildMockScanResult(restoredIntake, storedId),
    };
  }

  if (getApiMode() === "live") {
    return { intake: null, result: null, needsLiveFetchId: storedId };
  }

  return { intake: null, result: null };
}

export async function fetchReportById(
  id: string,
  signal?: AbortSignal,
): Promise<ScanResult | null> {
  if (getApiMode() !== "live") return null;
  let response: Response;
  try {
    response = await fetch(`/api/v1/scans/${encodeURIComponent(id)}`, {
      method: "GET",
      signal,
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
      throw new ApiError("Cancelled.", 0, "aborted");
    }
    throw new ApiError("We could not connect. Check your internet and try again.", 0, "network");
  }
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new ApiError("We could not load your report.", response.status, "server");
  }
  const data = (await response.json()) as ScanResult;
  return { ...data, mode: "live" };
}

/** Test-only hook to simulate a full browser tab refresh (clears RAM cache, keeps sessionStorage). */
export function _clearMemoryReportsForTest(): void {
  memoryReports.clear();
}
