import rawStatePreviews from "@state-data";
import resourcesHub from "@/data/resources-hub.json";
import ruleCorrections from "@/data/rule-corrections.json";
import plainRulesData from "@/data/plain-rules.json";
import stateVerificationData from "@/data/state-verification.json";

export interface StateRule {
  id?: string;
  text: string;
  plain?: { en: string; es: string };
  citation?: string;
  /** True only when this rule has a supporting quote from the law on file. */
  checked: boolean;
}

/** Present only for states where at least one rule has been checked. */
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
  rights: StateRule[];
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

export const NATIONAL_LEGAL_AID: LegalAidOrg[] = resourcesHub.national;

const RAW_RULE_COUNT = Object.values(rawStates).reduce(
  (sum, entry) => sum + (entry.rights?.length ?? 0),
  0,
);

const STATE_LIST: StateGuideData[] = Object.entries(rawStates)
  .map(([code, entry]) => {
    const verification = stateVerification[code];
    const checkedIds = new Set<string>(verification?.checked_rules ?? []);
    const rights: StateRule[] = (entry.rights ?? [])
      .map((rule, idx) => {
        const id = `us-lease.${code}.${String(idx + 1).padStart(3, "0")}`;
        const rawPlain = plainRules[id];
        const plain = rawPlain && "en" in rawPlain ? { en: rawPlain.en, es: rawPlain.es } : undefined;
        return {
          id,
          text: rule.text,
          plain,
          citation: citationOverrides[id] ?? rule.citation,
          checked: checkedIds.has(id),
        };
      })
      .filter((rule) => !omittedRuleIds.has(rule.id));

    return {
      code,
      name: entry.name,
      isTerritory: TERRITORY_CODES.has(code),
      region: REGION_BY_CODE[code] ?? "Territories",
      rights,
      programs: entry.programs ?? [],
      legalAid: legalAidByCode[code]?.legal_aid ?? [],
      lawCheck:
        verification && rights.some((rule) => rule.checked)
          ? {
              date: verification.date,
              checkedCount: rights.filter((rule) => rule.checked).length,
              totalCount: rights.length,
            }
          : null,
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

const STATE_MAP: Record<string, StateGuideData> = Object.fromEntries(
  STATE_LIST.map((s) => [s.code, s]),
);

export function getAllStates(): StateGuideData[] {
  return STATE_LIST;
}

export function getStateByCode(input?: string | null): StateGuideData | null {
  if (!input) return null;
  const upper = input.trim().toUpperCase();
  if (STATE_MAP[upper]) return STATE_MAP[upper];
  const byName = STATE_LIST.find((s) => s.name.toLowerCase() === input.trim().toLowerCase());
  return byName ?? null;
}

export function getStateName(code?: string | null): string {
  return getStateByCode(code)?.name ?? code ?? "";
}

const STATE_NAMES_ES: Record<string, string> = {
  CA: "California",
  DC: "Distrito de Columbia",
  HI: "Hawái",
  LA: "Luisiana",
  MI: "Míchigan",
  MS: "Misisipi",
  MO: "Misuri",
  NH: "Nuevo Hampshire",
  NJ: "Nueva Jersey",
  NM: "Nuevo México",
  NY: "Nueva York",
  NC: "Carolina del Norte",
  ND: "Dakota del Norte",
  PA: "Pensilvania",
  SC: "Carolina del Sur",
  SD: "Dakota del Sur",
  WV: "Virginia Occidental",
  PR: "Puerto Rico",
  GU: "Guam",
  VI: "Islas Vírgenes de EE. UU.",
  AS: "Samoa Americana",
  MP: "Islas Marianas del Norte",
};

function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function getStateDisplayName(code?: string | null, lang: "en" | "es" = "en"): string {
  if (!code) return "";
  const upper = code.trim().toUpperCase();
  if (lang === "es" && STATE_NAMES_ES[upper]) {
    return STATE_NAMES_ES[upper];
  }
  return getStateName(upper);
}

export function matchesStateQuery(state: { code: string; name: string }, query: string): boolean {
  const q = stripAccents(query.trim());
  if (!q) return true;
  const esName = STATE_NAMES_ES[state.code.toUpperCase()] ?? state.name;
  return (
    stripAccents(state.name).includes(q) ||
    stripAccents(esName).includes(q) ||
    state.code.toLowerCase().includes(q)
  );
}

/** Find a rule by its id. A citation alone is ambiguous: one statute can back several rules. */
export function findRuleById(ruleId?: string | null): StateRule | null {
  if (!ruleId) return null;
  const code = ruleId.split(".")[1];
  const state = getStateByCode(code);
  return state?.rights.find((r) => r.id === ruleId) ?? null;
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
  jurisdictions: STATE_LIST.length,
  rules: RAW_RULE_COUNT,
  programs: STATE_LIST.reduce((sum, s) => sum + s.programs.length, 0),
};
