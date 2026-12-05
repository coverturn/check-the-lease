import {
  isSafeSourceUrl,
  type ApprovalStage,
  type LoadedStateRule,
  type RuleQuote,
  type RuleStatus,
} from "./rule-display";

export {
  extractFirstSentence,
  formatRuleDate,
  getRuleReviewDate,
  getRuleShortDisplay,
  isSafeSourceUrl,
  type ApprovalStage,
  type LoadedStateRule,
  type RuleQuote,
  type RuleStatus,
} from "./rule-display";

export interface AuditedQuoteInput {
  /** Engine schema field: exact verbatim quote from the statute */
  quote?: string;
  /** Legacy sample alias for quote text */
  text?: string;
  /** Engine schema field: collected statute filename */
  file?: string;
  /** Optional section label */
  section?: string | null;
}

export interface AuditedRuleInput {
  id: string;
  /** Short plain line (English string, bilingual object, or null) */
  plain?: string | { en: string; es?: string } | null;
  /** Engine schema sibling field: Spanish short plain line */
  plain_es?: string | null;
  /** Full rule text close to the law */
  full: string;
  /** Engine schema sibling field: Spanish full rule text */
  full_es?: string | null;
  /** Engine schema field: noted gaps */
  gaps?: string[];
  citation?: string | null;
  /** Exact quotes from the law */
  quotes?: AuditedQuoteInput[];
  /** Official government or legislature page URL */
  source_url?: string | null;
  /** ISO YYYY-MM-DD or display date */
  last_checked?: string | null;
  status?: string;
  /** Approval stage: provisional (no tick) or final (tick) */
  approval_stage?: ApprovalStage | string | null;
  /** ISO YYYY-MM-DD review date when the rule changes */
  review_by?: string | null;
  /** Optional metadata for why the rule changes (used for date extraction only, never rendered as law wording) */
  review_reason?: string | null;
}

export interface AuditedStateRulesFile {
  /** Engine schema jurisdiction code (e.g. "TX", "CA") */
  code?: string;
  /** Engine schema human-readable name */
  name?: string;
  /** Legacy alias for code */
  state?: string;
  last_checked?: string | null;
  confirmed_count?: number;
  not_confirmed_count?: number;
  retired_count?: number;
  rules: AuditedRuleInput[];
}

declare global {
  const __SHOW_UNCONFIRMED__: boolean | undefined;
}

let testShowUnconfirmedOverride: boolean | null = null;

export function _setShowUnconfirmedForTest(value: boolean | null): void {
  testShowUnconfirmedOverride = value;
}

export function isShowUnconfirmedEnabled(override?: boolean): boolean {
  if (typeof override === "boolean") return override;
  if (testShowUnconfirmedOverride !== null) return testShowUnconfirmedOverride;
  if (typeof __SHOW_UNCONFIRMED__ === "boolean") return __SHOW_UNCONFIRMED__;
  // Fail closed: unconfirmed rules are never shown unless a build explicitly opts in.
  return false;
}

export function normalizeRuleStatus(raw?: string | null): RuleStatus {
  if (!raw) return "not_confirmed";
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (cleaned === "confirmed" || cleaned === "verified" || cleaned === "corrected") {
    return "confirmed";
  }
  if (cleaned === "retired" || cleaned === "superseded" || cleaned === "omitted") {
    return "retired";
  }
  return "not_confirmed";
}

export function normalizeApprovalStage(
  raw?: string | null,
  status?: RuleStatus,
): ApprovalStage | undefined {
  if (raw) {
    const cleaned = raw.trim().toLowerCase();
    if (cleaned === "provisional") return "provisional";
    if (cleaned === "final") return "final";
  }
  return status === "confirmed" ? "final" : undefined;
}

export function normalizeAuditedFile(
  payload: AuditedStateRulesFile | AuditedRuleInput[],
): { rules: LoadedStateRule[]; lastChecked?: string } {
  const isArray = Array.isArray(payload);
  const rawRules = isArray ? payload : payload.rules ?? [];
  const fileLastChecked = !isArray && payload.last_checked ? payload.last_checked : undefined;

  const rules: LoadedStateRule[] = rawRules
    .filter((r) => Boolean(r && typeof r.full === "string" && r.full.trim().length > 0))
    .map((r) => {
      const status = normalizeRuleStatus(r.status);
      const approvalStage = normalizeApprovalStage(r.approval_stage, status);

      let plain: { en: string; es?: string } | undefined;
      const siblingPlainEs =
        typeof r.plain_es === "string" && r.plain_es.trim() ? r.plain_es.trim() : undefined;
      if (typeof r.plain === "string" && r.plain.trim()) {
        plain = { en: r.plain.trim(), es: siblingPlainEs };
      } else if (
        r.plain &&
        typeof r.plain === "object" &&
        typeof r.plain.en === "string" &&
        r.plain.en.trim()
      ) {
        plain = {
          en: r.plain.en.trim(),
          es:
            typeof r.plain.es === "string" && r.plain.es.trim()
              ? r.plain.es.trim()
              : siblingPlainEs,
        };
      }

      const quotes: RuleQuote[] | undefined = Array.isArray(r.quotes)
        ? r.quotes
            .map((q) => {
              const rawText = typeof q?.quote === "string" ? q.quote : q?.text;
              if (!rawText || !rawText.trim()) return null;
              const entry: RuleQuote = { text: rawText.trim() };
              if (typeof q.section === "string" && q.section.trim()) {
                entry.section = q.section.trim();
              }
              if (typeof q.file === "string" && q.file.trim()) {
                entry.file = q.file.trim();
              }
              return entry;
            })
            .filter((q): q is RuleQuote => q !== null)
            .slice(0, 3)
        : undefined;

      const sourceUrl = isSafeSourceUrl(r.source_url) ? r.source_url!.trim() : undefined;
      const lastChecked = (r.last_checked ?? fileLastChecked)?.trim() || undefined;
      const full = r.full.trim();
      const fullEs =
        typeof r.full_es === "string" && r.full_es.trim() ? r.full_es.trim() : undefined;
      const reviewBy =
        typeof r.review_by === "string" && r.review_by.trim() ? r.review_by.trim() : undefined;
      const reviewReason =
        typeof r.review_reason === "string" && r.review_reason.trim()
          ? r.review_reason.trim()
          : undefined;

      return {
        id: r.id,
        text: full,
        full,
        fullEs,
        plain,
        citation: typeof r.citation === "string" && r.citation.trim() ? r.citation.trim() : undefined,
        quotes: quotes && quotes.length > 0 ? quotes : undefined,
        sourceUrl,
        lastChecked,
        status,
        approvalStage,
        reviewBy,
        reviewReason,
        checked: status === "confirmed",
        fromAuditedFile: true,
      };
    });

  return { rules, lastChecked: fileLastChecked };
}

export function filterVisibleRules(
  rules: LoadedStateRule[],
  showUnconfirmed: boolean = isShowUnconfirmedEnabled(),
): LoadedStateRule[] {
  if (showUnconfirmed) {
    return rules.filter((r) => r.status !== "retired");
  }
  return rules.filter((r) => r.status === "confirmed");
}

export function getLatestLastChecked(
  rules: Pick<LoadedStateRule, "status" | "lastChecked">[],
  fallback?: string,
): string | null {
  const candidates = rules
    .filter((r) => r.status === "confirmed" && r.lastChecked)
    .map((r) => r.lastChecked!);
  if (candidates.length === 0) {
    return fallback?.trim() || null;
  }
  // ISO YYYY-MM-DD strings sort chronologically lexicographically
  const sorted = [...candidates].sort();
  return sorted[sorted.length - 1];
}
