export type MapColorKey =
  | "navy"
  | "steel"
  | "slate"
  | "mist"
  | "sage"
  | "sage-soft"
  | "clay"
  | "clay-soft"
  | "sand"
  | "burgundy";

export interface StateColorTheme {
  key: MapColorKey;
  bgVar: string;
  /** "dark" backgrounds use --paper text; "light" backgrounds use --ink text (all >= 4.6:1 AA) */
  surface: "dark" | "light";
}

const DARK_KEYS = new Set<MapColorKey>(["navy", "steel", "slate", "burgundy"]);

export const STATE_COLOR_KEY: Record<string, MapColorKey> = {
  WA: "steel", OR: "clay", CA: "sage",
  AK: "slate", HI: "burgundy",
  ID: "sage", MT: "clay-soft", WY: "navy",
  CO: "mist", UT: "sage-soft", NV: "steel", AZ: "clay", NM: "burgundy",
  ND: "slate", SD: "mist", NE: "sage",
  KS: "sand", OK: "burgundy", TX: "navy",
  MN: "mist", WI: "slate", MI: "clay",
  IA: "sage-soft", IL: "sage", IN: "navy", OH: "sand",
  MO: "slate", AR: "mist", LA: "sage",
  KY: "clay", TN: "navy", VA: "sand",
  WV: "burgundy", NC: "slate", SC: "mist",
  GA: "clay", FL: "sage", AL: "navy", MS: "sand",
  NY: "burgundy", PA: "slate", ME: "mist",
  NH: "clay", VT: "sage", MA: "navy",
  RI: "sand", CT: "burgundy", NJ: "slate",
  DE: "mist", MD: "clay", DC: "sage",
  PR: "steel", GU: "mist", VI: "clay", AS: "burgundy", MP: "slate",
};

export function getStateColorTheme(code: string): StateColorTheme {
  const key = STATE_COLOR_KEY[code.toUpperCase()] ?? "navy";
  return {
    key,
    bgVar: `var(--map-${key})`,
    surface: DARK_KEYS.has(key) ? "dark" : "light",
  };
}
