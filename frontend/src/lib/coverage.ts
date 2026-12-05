import rawCoverage from "@coverage-data";

export type PlaceCoverageStatus = "confirmed" | "being_checked";

export interface PlaceCoverage {
  confirmed: number;
  not_confirmed: number;
  retired: number;
  last_checked: string | null;
}

export interface CoverageData {
  places_with_confirmed: number;
  confirmed_rules: number;
  places: Record<string, PlaceCoverage>;
}

export interface CoverageSummary {
  placesWithConfirmed: number;
  confirmedRules: number;
  totalPlaces: number;
}

type RawPlaceEntry = {
  code?: string;
  name?: string;
  confirmed?: number;
  not_confirmed?: number;
  notConfirmed?: number;
  retired?: number;
  last_checked?: string | null;
  lastChecked?: string | null;
};

type RawCoverageShape = {
  places_with_confirmed?: number;
  places_with_confirmed_rules?: number;
  placesWithConfirmed?: number;
  confirmed?: number;
  confirmed_rules?: number;
  confirmedRules?: number;
  totals?: {
    places_with_confirmed_rules?: number;
    confirmed?: number;
  };
  places?: Record<string, RawPlaceEntry> | RawPlaceEntry[];
};

const EMPTY_PLACE: PlaceCoverage = {
  confirmed: 0,
  not_confirmed: 0,
  retired: 0,
  last_checked: null,
};

function toNonNegInt(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function normalizeCoverage(raw: RawCoverageShape | null | undefined): CoverageData {
  const rawPlaces = raw?.places ?? {};
  const places: Record<string, PlaceCoverage> = {};

  let computedPlacesWithConfirmed = 0;
  let computedConfirmedRules = 0;

  const entries: Array<[string, RawPlaceEntry]> = Array.isArray(rawPlaces)
    ? rawPlaces
        .filter((item): item is RawPlaceEntry => Boolean(item && typeof item.code === "string"))
        .map((item) => [item.code!, item])
    : Object.entries(rawPlaces);

  for (const [rawCode, entry] of entries) {
    const code = rawCode.trim().toUpperCase();
    if (!code) continue;
    const confirmed = toNonNegInt(entry?.confirmed);
    const notConfirmed = toNonNegInt(entry?.not_confirmed ?? entry?.notConfirmed);
    const retired = toNonNegInt(entry?.retired);
    const rawDate = entry?.last_checked ?? entry?.lastChecked ?? null;
    const lastChecked = typeof rawDate === "string" && rawDate.trim() ? rawDate.trim() : null;

    if (confirmed > 0) {
      computedPlacesWithConfirmed += 1;
      computedConfirmedRules += confirmed;
    }

    places[code] = {
      confirmed,
      not_confirmed: notConfirmed,
      retired,
      last_checked: lastChecked,
    };
  }

  const explicitPlaces =
    raw?.places_with_confirmed_rules ??
    raw?.totals?.places_with_confirmed_rules ??
    raw?.places_with_confirmed ??
    raw?.placesWithConfirmed;
  const explicitRules =
    raw?.confirmed ??
    raw?.totals?.confirmed ??
    raw?.confirmed_rules ??
    raw?.confirmedRules;

  return {
    places_with_confirmed:
      typeof explicitPlaces === "number" && Number.isFinite(explicitPlaces) && explicitPlaces >= 0
        ? Math.floor(explicitPlaces)
        : computedPlacesWithConfirmed,
    confirmed_rules:
      typeof explicitRules === "number" && Number.isFinite(explicitRules) && explicitRules >= 0
        ? Math.floor(explicitRules)
        : computedConfirmedRules,
    places,
  };
}

const DEFAULT_COVERAGE: CoverageData = normalizeCoverage(rawCoverage as RawCoverageShape);

let testCoverageOverride: CoverageData | null = null;

/** Test-only hook to swap coverage.json data without touching build files. */
export function _setCoverageForTest(override: RawCoverageShape | null): void {
  testCoverageOverride = override ? normalizeCoverage(override) : null;
}

export function getCoverage(): CoverageData {
  return testCoverageOverride ?? DEFAULT_COVERAGE;
}

export function getCoverageSummary(): CoverageSummary {
  const data = getCoverage();
  return {
    placesWithConfirmed: data.places_with_confirmed,
    confirmedRules: data.confirmed_rules,
    totalPlaces: Object.keys(data.places).length,
  };
}

export function getPlaceCoverage(code?: string | null): PlaceCoverage {
  if (!code) return EMPTY_PLACE;
  const upper = code.trim().toUpperCase();
  return getCoverage().places[upper] ?? EMPTY_PLACE;
}

export function getPlaceCoverageStatus(code?: string | null): PlaceCoverageStatus {
  return getPlaceCoverage(code).confirmed > 0 ? "confirmed" : "being_checked";
}

export function formatConfirmedCoverageLine(
  lang: "en" | "es",
  summary: CoverageSummary = getCoverageSummary(),
): string {
  const { confirmedRules, placesWithConfirmed } = summary;
  if (confirmedRules === 0 || placesWithConfirmed === 0) {
    return lang === "es"
      ? "Todavía estamos revisando las reglas. La ayuda legal gratis está abajo."
      : "We are still checking rules. Free legal help is below.";
  }

  if (lang === "es") {
    const ruleWord = confirmedRules === 1 ? "regla confirmada" : "reglas confirmadas";
    const placeWord = placesWithConfirmed === 1 ? "lugar" : "lugares";
    return `${confirmedRules} ${ruleWord} en ${placesWithConfirmed} ${placeWord}. Ayuda legal gratis en cada estado.`;
  }

  const ruleWord = confirmedRules === 1 ? "confirmed rule" : "confirmed rules";
  const placeWord = placesWithConfirmed === 1 ? "place" : "places";
  return `${confirmedRules} ${ruleWord} in ${placesWithConfirmed} ${placeWord}. Free legal help for every state.`;
}
