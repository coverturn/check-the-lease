import rawStatePreviews from "@state-data";
import resourcesHub from "@/data/resources-hub.json";
import ruleCorrections from "@/data/rule-corrections.json";
import plainRulesData from "@/data/plain-rules.json";
import stateVerificationData from "@/data/state-verification.json";
import { getSpanishStateName, matchesStateQuery } from "@/lib/state-names";
import {
  filterVisibleRules,
  formatRuleDate,
  getLatestLastChecked,
  isShowUnconfirmedEnabled,
  normalizeAuditedFile,
  type AuditedRuleInput,
  type AuditedStateRulesFile,
  type LoadedStateRule,
  type RuleQuote,
  type RuleStatus,
} from "@/lib/rule-loader";

export { matchesStateQuery };
export type { RuleQuote, RuleStatus };

export type StateRule = LoadedStateRule;

/** Present only for states where at least one rule has been confirmed. */
export interface StateLawCheck {
  date: { en: string; es: string };
  checkedCount: number;
  totalCount: number;
}

type RawStateVerification = {
  date: { en: string; es: string };
  checked_rules: string[];
};

export interface StateProgram {
  name: string;
  org: string;
  who: string;
  what: string;
  category: string;
}

export interface LegalAidOrg {
  name: string;
  url: string;
  desc: string;
}

export interface StateGuideData {
  code: string;
  name: string;
  isTerritory: boolean;
  region: StateRegion;
  /** Visible rules after applying SHOW_UNCONFIRMED build flag */
  rights: StateRule[];
  /** All loaded rules before SHOW_UNCONFIRMED filtering */
  allRights: StateRule[];
  /** True when this place's rules came from a per-place audited JSON file */
  hasAuditedFile: boolean;
  /** Latest confirmed last_checked date (ISO or formatted) */
  lastChecked: string | null;
  programs: StateProgram[];
  legalAid: LegalAidOrg[];
  lawCheck: StateLawCheck | null;
}

export type StateRegion = "Northeast" | "South" | "Midwest" | "West" | "Territories";

export const ALL_REGIONS: readonly ("All" | StateRegion)[] = [
  "All",
  "Northeast",
  "South",
  "Midwest",
  "West",
  "Territories",
] as const;

export const TERRITORY_CODES = new Set(["DC", "PR", "GU", "VI", "AS", "MP"]);

const REGION_BY_CODE: Record<string, StateRegion> = {
  ME: "Northeast", NH: "Northeast", VT: "Northeast", MA: "Northeast", RI: "Northeast",
  CT: "Northeast", NY: "Northeast", NJ: "Northeast", PA: "Northeast",
  DE: "South", MD: "South", DC: "South", VA: "South", WV: "South", NC: "South",
  SC: "South", GA: "South", FL: "South", KY: "South", TN: "South", AL: "South",
  MS: "South", AR: "South", LA: "South", OK: "South", TX: "South",
  OH: "Midwest", MI: "Midwest", IN: "Midwest", IL: "Midwest", WI: "Midwest",
  MN: "Midwest", IA: "Midwest", MO: "Midwest", ND: "Midwest", SD: "Midwest",
  NE: "Midwest", KS: "Midwest",
  MT: "West", ID: "West", WY: "West", CO: "West", NM: "West", AZ: "West",
  UT: "West", NV: "West", WA: "West", OR: "West", CA: "West", AK: "West", HI: "West",
  PR: "Territories", GU: "Territories", VI: "Territories", AS: "Territories", MP: "Territories",
};

type RawStateEntry = {
  name: string;
  rights?: { text: string; citation?: string }[];
  programs?: StateProgram[];
};

const rawStates = (rawStatePreviews as { states: Record<string, RawStateEntry> }).states;
const legalAidByCode = resourcesHub.states as Record<string, { name: string; legal_aid: LegalAidOrg[] }>;
const omittedRuleIds = new Set<string>(ruleCorrections.omit ?? []);
const citationOverrides: Record<string, string> = ruleCorrections.citations ?? {};
type RawPlainEntry = { en: string; es: string } | { unsimplified: true; reason: string };
const plainRules = plainRulesData as Record<string, RawPlainEntry>;
const stateVerification = stateVerificationData as Record<string, RawStateVerification>;

/** Auto-discovered per-place audited rule files dropped into frontend/data/audited/<ST>.json (and legacy src/data/rules/) */
const legacyRuleModules = import.meta.glob<AuditedStateRulesFile | AuditedRuleInput[]>(
  "../data/rules/*.json",
  { eager: true, import: "default" },
);
const auditedDropModules = import.meta.glob<AuditedStateRulesFile | AuditedRuleInput[]>(
  "../../data/audited/*.json",
  { eager: true, import: "default" },
);

const DISCOVERED_AUDITED_BY_CODE: Record<string, AuditedStateRulesFile | AuditedRuleInput[]> = {};
for (const modules of [legacyRuleModules, auditedDropModules]) {
  for (const [filePath, payload] of Object.entries(modules)) {
    if (/\/coverage\.json$/i.test(filePath)) continue;
    const match = filePath.match(/\/([A-Za-z][A-Za-z0-9]{1,3})\.json$/);
    if (match && payload) {
      DISCOVERED_AUDITED_BY_CODE[match[1].toUpperCase()] = payload;
    }
  }
}

let testAuditedFilesOverride: Record<string, AuditedStateRulesFile | AuditedRuleInput[]> | null = null;
let cachedKey = "";
let cachedList: StateGuideData[] = [];
let cachedMap: Record<string, StateGuideData> = {};

/** Test-only hook to inject fake sample per-place audited JSON files without touching real data. */
export function _setAuditedRuleFilesForTest(
  files: Record<string, AuditedStateRulesFile | AuditedRuleInput[]> | null,
): void {
  testAuditedFilesOverride = files;
  cachedKey = "";
}

export const NATIONAL_LEGAL_AID: LegalAidOrg[] = resourcesHub.national;

const RAW_RULE_COUNT = Object.values(rawStates).reduce(
  (sum, entry) => sum + (entry.rights?.length ?? 0),
  0,
);

function buildStateList(showUnconfirmed: boolean): StateGuideData[] {
  const auditedByCode = testAuditedFilesOverride ?? DISCOVERED_AUDITED_BY_CODE;

  return Object.entries(rawStates)
    .map(([code, entry]) => {
      const auditedPayload = auditedByCode[code];
      let allRights: StateRule[];
      let hasAuditedFile = false;
      let latestDateRaw: string | null = null;
      let legacyDate: { en: string; es: string } | null = null;

      if (auditedPayload) {
        hasAuditedFile = true;
        const normalized = normalizeAuditedFile(auditedPayload);
        allRights = normalized.rules;
        latestDateRaw = getLatestLastChecked(allRights, normalized.lastChecked);
      } else {
        const verification = stateVerification[code];
        const checkedIds = new Set<string>(verification?.checked_rules ?? []);
        legacyDate = verification?.date ?? null;
        allRights = (entry.rights ?? [])
          .map((rule, idx) => {
            const id = `us-lease.${code}.${String(idx + 1).padStart(3, "0")}`;
            const rawPlain = plainRules[id];
            const plain = rawPlain && "en" in rawPlain ? { en: rawPlain.en, es: rawPlain.es } : undefined;
            const isChecked = checkedIds.has(id);
            const status: RuleStatus = isChecked ? "confirmed" : "not_confirmed";
            return {
              id,
              text: rule.text,
              full: rule.text,
              plain,
              citation: citationOverrides[id] ?? rule.citation,
              lastChecked: isChecked ? verification?.date.en : undefined,
              status,
              approvalStage: isChecked ? ("final" as const) : undefined,
              checked: isChecked,
              fromAuditedFile: false,
            };
          })
          .filter((rule) => !omittedRuleIds.has(rule.id!));
        latestDateRaw = allRights.some((r) => r.checked) ? verification?.date.en ?? null : null;
      }

      const visibleRights = filterVisibleRules(allRights, showUnconfirmed);
      const confirmedCount = allRights.filter((r) => r.status === "confirmed").length;
      const nonRetiredCount = allRights.filter((r) => r.status !== "retired").length;

      const dateObj: { en: string; es: string } | null =
        legacyDate && !hasAuditedFile
          ? legacyDate
          : latestDateRaw
            ? {
                en: formatRuleDate(latestDateRaw, "en") ?? latestDateRaw,
                es: formatRuleDate(latestDateRaw, "es") ?? latestDateRaw,
              }
            : null;

      return {
        code,
        name: entry.name,
        isTerritory: TERRITORY_CODES.has(code),
        region: REGION_BY_CODE[code] ?? "Territories",
        rights: visibleRights,
        allRights,
        hasAuditedFile,
        lastChecked: latestDateRaw,
        programs: entry.programs ?? [],
        legalAid: legalAidByCode[code]?.legal_aid ?? [],
        lawCheck:
          confirmedCount > 0 && dateObj
            ? {
                date: dateObj,
                checkedCount: confirmedCount,
                totalCount: showUnconfirmed ? nonRetiredCount : confirmedCount,
              }
            : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function ensureCache(): { list: StateGuideData[]; map: Record<string, StateGuideData> } {
  const showUnconfirmed = isShowUnconfirmedEnabled();
  const key = `${showUnconfirmed ? "1" : "0"}:${testAuditedFilesOverride ? "test" : "prod"}`;
  if (cachedKey !== key || cachedList.length === 0) {
    cachedList = buildStateList(showUnconfirmed);
    cachedMap = Object.fromEntries(cachedList.map((s) => [s.code, s]));
    cachedKey = key;
  }
  return { list: cachedList, map: cachedMap };
}

export function getAllStates(): StateGuideData[] {
  return ensureCache().list;
}

export function getStateByCode(input?: string | null): StateGuideData | null {
  if (!input) return null;
  const { list, map } = ensureCache();
  const upper = input.trim().toUpperCase();
  if (map[upper]) return map[upper];
  const byName = list.find((s) => s.name.toLowerCase() === input.trim().toLowerCase());
  return byName ?? null;
}

export function getStateName(code?: string | null): string {
  return getStateByCode(code)?.name ?? code ?? "";
}

export function getStateDisplayName(code?: string | null, lang: "en" | "es" = "en"): string {
  if (!code) return "";
  if (lang === "es") {
    const es = getSpanishStateName(code);
    if (es) return es;
  }
  return getStateName(code);
}

/** Find a rule by its id. A citation alone is ambiguous: one statute can back several rules. */
export function findRuleById(ruleId?: string | null): StateRule | null {
  if (!ruleId) return null;
  const code = ruleId.split(".")[1];
  const state = getStateByCode(code);
  if (!state) return null;
  return (
    state.rights.find((r) => r.id === ruleId) ??
    state.allRights.find((r) => r.id === ruleId) ??
    null
  );
}

export function findRuleByCitation(stateCode: string, citation?: string): StateRule | null {
  if (!citation) return null;
  const state = getStateByCode(stateCode);
  if (!state) return null;
  const normalized = citation.toLowerCase().replace(/\s+/g, " ").trim();
  return (
    state.rights.find((r) => {
      if (!r.citation) return false;
      const rc = r.citation.toLowerCase().replace(/\s+/g, " ").trim();
      return rc === normalized || rc.includes(normalized) || normalized.includes(rc);
    }) ?? null
  );
}

export const STATE_TOTALS = {
  jurisdictions: Object.keys(rawStates).length,
  rules: RAW_RULE_COUNT,
  programs: Object.values(rawStates).reduce((sum, s) => sum + (s.programs?.length ?? 0), 0),
};
