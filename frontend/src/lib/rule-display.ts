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

    if (i === trimmed.length - 1) return trimmed;

    let nextIdx = i + 1;
    while (nextIdx < trimmed.length && /["')\]”’]/.test(trimmed[nextIdx])) {
      nextIdx++;
    }
    if (nextIdx >= trimmed.length) return trimmed;
    if (!/\s/.test(trimmed[nextIdx])) continue;

    if (ch === "." && i > 0 && /\d/.test(trimmed[i - 1]) && /\d/.test(trimmed[i + 1] ?? "")) {
      continue;
    }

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

  // No plain line: show the whole rule, never its first sentence. Audited rules are statute
  // wording, and cutting a list after "(1) In case of emergency." changes what the law says.
  if (lang === "es" && rule.fullEs && rule.fullEs.trim()) {
    return {
      text: rule.fullEs.trim(),
      isEnglishFallback: false,
      hasExplicitPlain: false,
    };
  }

  return {
    text: (rule.full || rule.text).trim(),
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
