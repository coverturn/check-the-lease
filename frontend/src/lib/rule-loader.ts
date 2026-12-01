export type RuleStatus = "confirmed" | "not_confirmed" | "retired";
export type ApprovalStage = "provisional" | "final";

export interface RuleQuote {
  /** Exact quote from the law */
  text: string;
  /** Specific section label for this quote (e.g. "§ 1950.5(c)") */
  section?: string;
  /** Collected statute filename from engine export (e.g. "statutes/TX/prop_92.txt") */
  file?: string;
}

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

export interface LoadedStateRule {
  id?: string;
  /** Full rule text (alias kept for backwards compatibility with legacy consumers) */
  text: string;
  /** Full rule text close to the law (English) */
  full: string;
  /** Optional full rule text in Spanish */
  fullEs?: string;
  /** Optional short plain line */
  plain?: { en: string; es?: string };
  citation?: string;
  /** Exact quotes from the law */
  quotes?: RuleQuote[];
  /** Official government or legislature link */
  sourceUrl?: string;
  /** ISO YYYY-MM-DD or display date */
  lastChecked?: string;
  status: RuleStatus;
  /** Approval stage for confirmed rules ("provisional" or "final") */
  approvalStage?: ApprovalStage;
  /** ISO YYYY-MM-DD review date when a rule changes */
  reviewBy?: string;
  /** Raw review_reason metadata (never rendered as prose; date extraction fallback only) */
  reviewReason?: string;
  /** True only when status === "confirmed" */
  checked: boolean;
  /** True when loaded from a per-place audited JSON file */
  fromAuditedFile: boolean;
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
  return true;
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

const ABBREVIATIONS = new Set([
  "cal", "civ", "rev", "stat", "ann", "code", "sec", "ch", "art", "no", "nos",
  "inc", "ltd", "corp", "u.s", "u.s.c", "c.f.r", "e.g", "i.e", "vs", "v",
  "etc", "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept",
  "oct", "nov", "dec", "st", "dr", "mr", "mrs", "ms", "d.c", "n.y", "n.j",
]);

/**
 * Extract the first complete sentence of a full rule cleanly, without breaking
 * on decimal numbers, currency amounts, or common legal abbreviations.
 */
export function extractFirstSentence(input: string): string {
  const trimmed = input.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch !== "." && ch !== "!" && ch !== "?") continue;

    // End of string is always a sentence end
    if (i === trimmed.length - 1) return trimmed;

    // Must be followed by whitespace (optionally after a closing quote/paren)
    let nextIdx = i + 1;
    while (nextIdx < trimmed.length && /["')\]”’]/.test(trimmed[nextIdx])) {
      nextIdx++;
    }
    if (nextIdx >= trimmed.length) return trimmed;
    if (!/\s/.test(trimmed[nextIdx])) continue;

    // Skip decimal numbers like 1.5
    if (ch === "." && i > 0 && /\d/.test(trimmed[i - 1]) && /\d/.test(trimmed[i + 1] ?? "")) {
      continue;
    }

    // Skip common legal abbreviations like "Cal." or "U.S.C."
    if (ch === ".") {
      const before = trimmed.slice(0, i);
      const tokenMatch = before.match(/([A-Za-z.]+)$/);
      if (tokenMatch) {
        const token = tokenMatch[1].toLowerCase().replace(/^\.+/, "");
        if (ABBREVIATIONS.has(token) || token.length === 1) {
          continue;
        }
      }
    }

    return trimmed.slice(0, nextIdx).trim();
  }

  return trimmed;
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

/**
 * Resolve the change date for a rule with review_by.
 * Uses review_by directly when it is an ISO date, or extracts an ISO date from review_reason
 * as a fallback, and never returns free-text law wording.
 */
export function getRuleReviewDate(
  rule?: Pick<LoadedStateRule, "reviewBy" | "reviewReason"> | null,
): string | null {
  if (!rule?.reviewBy) return null;
  const direct = rule.reviewBy.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(direct)) return direct;
  if (rule.reviewReason) {
    const isoInReason = rule.reviewReason.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (isoInReason) return isoInReason[1];
  }
  return null;
}

export function getRuleShortDisplay(
  rule: Pick<LoadedStateRule, "plain" | "full" | "fullEs" | "text">,
  lang: "en" | "es",
): { text: string; isEnglishFallback: boolean; hasExplicitPlain: boolean } {
  if (rule.plain) {
    if (lang === "es") {
      if (rule.plain.es && rule.plain.es.trim()) {
        return { text: rule.plain.es.trim(), isEnglishFallback: false, hasExplicitPlain: true };
      }
      if (rule.fullEs && rule.fullEs.trim()) {
        return {
          text: extractFirstSentence(rule.fullEs),
          isEnglishFallback: false,
          hasExplicitPlain: false,
        };
      }
      return { text: rule.plain.en.trim(), isEnglishFallback: true, hasExplicitPlain: true };
    }
    return { text: rule.plain.en.trim(), isEnglishFallback: false, hasExplicitPlain: true };
  }

  if (lang === "es" && rule.fullEs && rule.fullEs.trim()) {
    return {
      text: extractFirstSentence(rule.fullEs),
      isEnglishFallback: false,
      hasExplicitPlain: false,
    };
  }

  const first = extractFirstSentence(rule.full || rule.text);
  return {
    text: first,
    isEnglishFallback: lang === "es",
    hasExplicitPlain: false,
  };
}

export function isSafeSourceUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const MONTHS_EN = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTHS_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** Format ISO YYYY-MM-DD dates in US English or Spanish; pass pre-formatted strings through. */
export function formatRuleDate(raw?: string | null, lang: "en" | "es" = "en"): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!iso) return trimmed;
  const year = Number(iso[1]);
  const monthIdx = Number(iso[2]) - 1;
  const day = Number(iso[3]);
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return trimmed;
  if (lang === "es") {
    return `${day} de ${MONTHS_ES[monthIdx]} de ${year}`;
  }
  return `${MONTHS_EN[monthIdx]} ${day}, ${year}`;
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
