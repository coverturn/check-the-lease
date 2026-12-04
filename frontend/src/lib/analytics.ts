type PosthogClient = {
  init: (key: string, opts: Record<string, unknown>) => void;
  opt_in_capturing: () => void;
  opt_out_capturing: () => void;
  capture: (event: string, properties: Record<string, SafePropertyValue>) => void;
};

let posthogClient: PosthogClient | null = null;
let posthogLoading: Promise<PosthogClient | null> | null = null;

export type AnalyticsEvent =
  | "page_view"
  | "landed"
  | "upload_started"
  | "upload_succeeded"
  | "upload_failed"
  | "scan_started"
  | "scan_completed"
  | "report_shown"
  | "results_viewed"
  | "tab_opened"
  | "copy_message_used"
  | "language_switched"
  | "exported_or_copied"
  | "feedback_given"
  | "wrong_result_reported"
  | "state_page_viewed";

export type UploadFailureReason =
  | "missing_file"
  | "invalid_type"
  | "file_too_large"
  | "network_error"
  | "server_error"
  | "busy"
  | "cancelled"
  | "unsupported_place";

export type ReportTabName = "flags" | "terms" | "missing" | "questions" | "ask";

export type ConsentStatus = "accepted" | "rejected" | "unset";

export const CONSENT_STORAGE_KEY = "ctl-analytics-consent";

export const ALLOWED_ANALYTICS_PROPERTIES = new Set<string>([
  "state",
  "language",
  "from_language",
  "perspective",
  "stage",
  "page",
  "file_type",
  "file_size_bucket",
  "reason_code",
  "tab",
  "issue_count",
  "high_count",
  "medium_count",
  "low_count",
  "missing_count",
  "question_count",
  "escalated",
  "action",
  "rating",
  "include_scan",
  "mode",
  "duration_ms",
]);

const ENUM_VALUE_GUARDS: Record<string, Set<string>> = {
  language: new Set(["en", "es"]),
  from_language: new Set(["en", "es"]),
  perspective: new Set(["renter", "landlord", "both"]),
  stage: new Set(["before", "already"]),
  file_type: new Set(["pdf", "docx", "text", "image", "other"]),
  file_size_bucket: new Set(["<1mb", "1-5mb", "5-25mb"]),
  reason_code: new Set([
    "missing_file",
    "invalid_type",
    "file_too_large",
    "network_error",
    "server_error",
    "busy",
    "cancelled",
    "unsupported_place",
  ]),
  tab: new Set(["flags", "terms", "missing", "questions", "ask"]),
  action: new Set(["copy", "print", "copy_message", "copy_message_english"]),
  rating: new Set(["up", "down"]),
  mode: new Set(["mock", "live"]),
};

const STATE_CODE_RE = /^[A-Z][A-Z0-9]{1,3}$/;
const KNOWN_STATIC_PAGES = new Set([
  "/",
  "/check",
  "/states",
  "/how-its-built",
  "/about",
  "/build-log",
  "/privacy",
  "/terms",
  "/results/demo",
]);
const STATE_PAGE_RE = /^\/states\/[a-z]{2}$/;

export type SafePropertyValue = string | number | boolean;
export type AnalyticsProperties = Record<string, unknown>;

export interface AnalyticsTransport {
  capture: (event: AnalyticsEvent, properties: Record<string, SafePropertyValue>) => void;
}

let initialized = false;
let customTransport: AnalyticsTransport | null = null;
const listeners = new Set<(status: ConsentStatus) => void>();

export function sanitizeAnalyticsPagePath(raw: string): string {
  const pathOnly = (raw.split("?")[0].split("#")[0].replace(/\/+$/, "") || "/").toLowerCase();
  if (KNOWN_STATIC_PAGES.has(pathOnly)) return pathOnly;
  if (STATE_PAGE_RE.test(pathOnly)) return pathOnly;
  if (pathOnly.startsWith("/results/")) return "/results/:id";
  return "/not-found";
}

export function getConsentStatus(): ConsentStatus {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (raw === "accepted" || raw === "rejected") return raw;
  } catch {
    /* storage unavailable */
  }
  return "unset";
}

export function subscribeConsent(listener: (status: ConsentStatus) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyConsent(status: ConsentStatus): void {
  listeners.forEach((fn) => fn(status));
}

function ensurePosthogInit(): Promise<PosthogClient | null> {
  if (initialized && posthogClient) return Promise.resolve(posthogClient);
  if (posthogLoading) return posthogLoading;
  const key = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
  const host = (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || "https://us.i.posthog.com";
  if (!key) return Promise.resolve(null);

  posthogLoading = import("posthog-js")
    .then((mod) => {
      const client = (mod.default ?? mod) as PosthogClient;
      client.init(key, {
        api_host: host,
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_session_recording: true,
        disable_surveys: true,
        persistence: "memory",
        respect_dnt: true,
      });
      posthogClient = client;
      initialized = true;
      return client;
    })
    .catch(() => null);

  return posthogLoading;
}

export function setConsentStatus(status: "accepted" | "rejected"): void {
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, status);
  } catch {
    /* storage unavailable */
  }

  if (status === "accepted") {
    void ensurePosthogInit().then((client) => {
      client?.opt_in_capturing();
    });
  } else if (initialized && posthogClient) {
    posthogClient.opt_out_capturing();
  }

  notifyConsent(status);
}

/**
 * Strips any property key not on ALLOWED_ANALYTICS_PROPERTIES and validates string values
 * against closed enums or sanitized route patterns. Guarantees lease text, file names,
 * finding text, and free text can never be sent through the analytics wrapper.
 */
export function sanitizeAnalyticsProperties(
  properties?: AnalyticsProperties,
): Record<string, SafePropertyValue> {
  const clean: Record<string, SafePropertyValue> = {};
  if (!properties) return clean;

  for (const [key, value] of Object.entries(properties)) {
    if (!ALLOWED_ANALYTICS_PROPERTIES.has(key)) continue;

    if (typeof value === "boolean") {
      clean[key] = value;
      continue;
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      clean[key] = value;
      continue;
    }

    if (typeof value === "string") {
      if (key === "page") {
        clean[key] = sanitizeAnalyticsPagePath(value);
        continue;
      }
      if (key === "state") {
        const upper = value.trim().toUpperCase();
        if (STATE_CODE_RE.test(upper)) clean[key] = upper;
        continue;
      }
      const allowedValues = ENUM_VALUE_GUARDS[key];
      if (allowedValues && allowedValues.has(value)) {
        clean[key] = value;
      }
    }
  }
  return clean;
}

export function bucketFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return "<1mb";
  if (bytes < 5 * 1024 * 1024) return "1-5mb";
  return "5-25mb";
}

export function classifyFileType(file: File): string {
  const name = file.name.toLowerCase();
  if (file.type.includes("pdf") || name.endsWith(".pdf")) return "pdf";
  if (name.endsWith(".docx") || file.type.includes("wordprocessingml")) return "docx";
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/.test(name)) return "image";
  if (file.type.startsWith("text/") || name.endsWith(".txt")) return "text";
  return "other";
}

export function track(event: AnalyticsEvent, properties?: AnalyticsProperties): boolean {
  if (getConsentStatus() !== "accepted") {
    return false;
  }

  const safeProps = sanitizeAnalyticsProperties(properties);

  if (customTransport) {
    customTransport.capture(event, safeProps);
    return true;
  }

  if (initialized && posthogClient) {
    posthogClient.capture(event, safeProps);
    return true;
  }

  void ensurePosthogInit().then((client) => {
    client?.capture(event, safeProps);
  });

  return false;
}

/** Test hook to inspect captured events without touching network. */
export function _setAnalyticsTransportForTest(transport: AnalyticsTransport | null): void {
  customTransport = transport;
}

/** Test hook to reset initialization state between runs. */
export function _resetAnalyticsForTest(): void {
  initialized = false;
  posthogClient = null;
  posthogLoading = null;
  customTransport = null;
}
