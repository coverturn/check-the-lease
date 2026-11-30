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
  explanation: string;
  citation?: string;
  original_quote?: string;
  matched_phrase?: string;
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
  code: "busy" | "invalid" | "network" | "server";

  constructor(message: string, status: number, code: "busy" | "invalid" | "network" | "server") {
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

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  },
): Promise<ScanResult> {
  const mode = getApiMode();
  const stepDelay = options?.stepDelayMs ?? 190;

  if (mode === "mock") {
    const steps = createInitialSteps();
    for (let i = 0; i < steps.length; i++) {
      steps[i] = { ...steps[i], status: "active" };
      options?.onProgress?.([...steps]);
      await delay(stepDelay);
      steps[i] = { ...steps[i], status: "done" };
      options?.onProgress?.([...steps]);
    }
    const scanId = `scan-${Math.random().toString(36).slice(2, 10)}`;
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
    });
  } catch {
    throw new ApiError("Could not reach the analysis service. Check your connection and try again.", 0, "network");
  }

  if (response.status === 429) {
    throw new ApiError("The service is busy right now. Please wait a moment and try again.", 429, "busy");
  }

  if (!response.ok) {
    throw new ApiError("We could not complete this lease check right now. Please try again.", response.status, response.status >= 500 ? "server" : "invalid");
  }

  const data = (await response.json()) as ScanResult;
  const doneSteps: PipelineStepState[] = PIPELINE_STEP_IDS.map((id) => ({ id, status: "done" }));
  options?.onProgress?.(doneSteps);
  return { ...data, mode: "live" };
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
          : "We do not have state rules on file for that jurisdiction.",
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
          ? `No encontramos una regla específica sobre eso en el resumen actual de ${state.name}. Revisa las reglas estatales abajo o consulta con asistencia legal local.`
          : `I did not find a direct match for that question in our ${state.name} rules on file. Check the state rules listed on this page or reach out to a local legal aid office for guidance.`,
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
    throw new ApiError("Could not reach the service. Please try again.", 0, "network");
  }

  if (response.status === 429) {
    throw new ApiError("Too many questions right now. Please wait a minute and try again.", 429, "busy");
  }

  if (!response.ok) {
    throw new ApiError("Could not answer that question right now.", response.status, "server");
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
    throw new ApiError("Could not send feedback right now.", 0, "network");
  }

  if (!response.ok) {
    throw new ApiError("Could not send feedback right now.", response.status, "server");
  }

  return (await response.json()) as FeedbackResponse;
}

export const SESSION_KEYS = {
  intake: "ctl-intake",
  result: "ctl-scan-result",
  preselectState: "ctl-preselect-state",
} as const;

export function saveScanToSession(intake: ScanIntake, result: ScanResult): void {
  try {
    sessionStorage.setItem(SESSION_KEYS.intake, JSON.stringify(intake));
    sessionStorage.setItem(SESSION_KEYS.result, JSON.stringify(result));
  } catch {
    /* sessionStorage unavailable */
  }
}

export function loadScanFromSession(): { intake: ScanIntake | null; result: ScanResult | null } {
  try {
    const rawIntake = sessionStorage.getItem(SESSION_KEYS.intake);
    const rawResult = sessionStorage.getItem(SESSION_KEYS.result);
    return {
      intake: rawIntake ? (JSON.parse(rawIntake) as ScanIntake) : null,
      result: rawResult ? (JSON.parse(rawResult) as ScanResult) : null,
    };
  } catch {
    return { intake: null, result: null };
  }
}
