export type RuleStatus = "confirmed" | "not_confirmed" | "retired";

export interface RuleQuote {
  /** Exact quote from the law */
  text: string;
  /** Specific section label for this quote (e.g. "§ 1950.5(c)") */
  section?: string;
}

export interface AuditedRuleInput {
  id: string;
  /** Short plain line, either bilingual or English string; optional while plain lines are written later */
  plain?: string | { en: string; es?: string } | null;
  /** Full rule text close to the law */
  full: string;
  citation?: string;
  /** 1 to 3 exact quotes from the law */
  quotes?: RuleQuote[];
  /** Official government or legislature page URL */
  source_url?: string;
  /** ISO YYYY-MM-DD or display date */
  last_checked?: string;
  status?: string;
}

export interface AuditedStateRulesFile {
  state?: string;
  last_checked?: string;
  rules: AuditedRuleInput[];
}

export interface LoadedStateRule {
  id?: string;
  /** Full rule text (alias kept for backwards compatibility with legacy consumers) */
  text: string;
  /** Full rule text close to the law */
  full: string;
  /** Optional short plain line */
  plain?: { en: string; es?: string };
  citation?: string;
  /** 1 to 3 exact quotes from the law with section */
  quotes?: RuleQuote[];
  /** Official government or legislature link */
  sourceUrl?: string;
  /** ISO YYYY-MM-DD or display date */
  lastChecked?: string;
  status: RuleStatus;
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

export function getRuleShortDisplay(
  rule: Pick<LoadedStateRule, "plain" | "full" | "text">,
  lang: "en" | "es",
): { text: string; isEnglishFallback: boolean; hasExplicitPlain: boolean } {
  if (rule.plain) {
    if (lang === "es") {
      if (rule.plain.es && rule.plain.es.trim()) {
        return { text: rule.plain.es.trim(), isEnglishFallback: false, hasExplicitPlain: true };
      }
      return { text: rule.plain.en.trim(), isEnglishFallback: true, hasExplicitPlain: true };
    }
    return { text: rule.plain.en.trim(), isEnglishFallback: false, hasExplicitPlain: true };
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
  const fileLastChecked = !isArray ? payload.last_checked : undefined;

  const rules: LoadedStateRule[] = rawRules
    .filter((r) => Boolean(r && typeof r.full === "string" && r.full.trim().length > 0))
    .map((r) => {
      const status = normalizeRuleStatus(r.status);
      let plain: { en: string; es?: string } | undefined;
      if (typeof r.plain === "string" && r.plain.trim()) {
        plain = { en: r.plain.trim() };
      } else if (r.plain && typeof r.plain === "object" && typeof r.plain.en === "string" && r.plain.en.trim()) {
        plain = {
          en: r.plain.en.trim(),
          es: typeof r.plain.es === "string" && r.plain.es.trim() ? r.plain.es.trim() : undefined,
        };
      }

      const quotes: RuleQuote[] | undefined = Array.isArray(r.quotes)
        ? r.quotes
            .filter((q) => Boolean(q && typeof q.text === "string" && q.text.trim()))
            .slice(0, 3)
            .map((q) => ({
              text: q.text.trim(),
              section: typeof q.section === "string" && q.section.trim() ? q.section.trim() : undefined,
            }))
        : undefined;

      const sourceUrl = isSafeSourceUrl(r.source_url) ? r.source_url!.trim() : undefined;
      const lastChecked = (r.last_checked ?? fileLastChecked)?.trim() || undefined;
      const full = r.full.trim();

      return {
        id: r.id,
        text: full,
        full,
        plain,
        citation: r.citation?.trim() || undefined,
        quotes: quotes && quotes.length > 0 ? quotes : undefined,
        sourceUrl,
        lastChecked,
        status,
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
    return rules;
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
