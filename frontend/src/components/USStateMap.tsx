import { useState, useRef, useCallback } from "react";
import { ComposableMap, Geographies, Geography } from "react-simple-maps";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { cn } from "@/lib/utils";

const GEO_URL = "/us-states.json";

const FIPS_TO_ABBR: Record<string, string> = {
  "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA",
  "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL",
  "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN",
  "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME",
  "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS",
  "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH",
  "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND",
  "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI",
  "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT",
  "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI",
  "56": "WY",
};

export const STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "Washington D.C.",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan",
  MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota",
  OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  PR: "Puerto Rico", GU: "Guam", VI: "US Virgin Islands",
  AS: "American Samoa", MP: "N. Mariana Islands",
};

const STATE_FILL_VAR: Record<string, string> = {
  WA: "var(--map-steel)", OR: "var(--map-clay)", CA: "var(--map-sage)",
  AK: "var(--map-slate)", HI: "var(--map-burgundy)",
  ID: "var(--map-sage)", MT: "var(--map-clay-soft)", WY: "var(--map-navy)",
  CO: "var(--map-mist)", UT: "var(--map-sage-soft)", NV: "var(--map-steel)", AZ: "var(--map-clay)", NM: "var(--map-burgundy)",
  ND: "var(--map-slate)", SD: "var(--map-mist)", NE: "var(--map-sage)",
  KS: "var(--map-sand)", OK: "var(--map-burgundy)", TX: "var(--map-navy)",
  MN: "var(--map-mist)", WI: "var(--map-slate)", MI: "var(--map-clay)",
  IA: "var(--map-sage-soft)", IL: "var(--map-sage)", IN: "var(--map-navy)", OH: "var(--map-sand)",
  MO: "var(--map-slate)", AR: "var(--map-mist)", LA: "var(--map-sage)",
  KY: "var(--map-clay)", TN: "var(--map-navy)", VA: "var(--map-sand)",
  WV: "var(--map-burgundy)", NC: "var(--map-slate)", SC: "var(--map-mist)",
  GA: "var(--map-clay)", FL: "var(--map-sage)", AL: "var(--map-navy)", MS: "var(--map-sand)",
  NY: "var(--map-burgundy)", PA: "var(--map-slate)", ME: "var(--map-mist)",
  NH: "var(--map-clay)", VT: "var(--map-sage)", MA: "var(--map-navy)",
  RI: "var(--map-sand)", CT: "var(--map-burgundy)", NJ: "var(--map-slate)",
  DE: "var(--map-mist)", MD: "var(--map-clay)", DC: "var(--map-sage)",
};

const TERRITORY_INFO: { abbr: string; fillVar: string }[] = [
  { abbr: "DC", fillVar: "var(--map-sage)" },
  { abbr: "PR", fillVar: "var(--map-steel)" },
  { abbr: "GU", fillVar: "var(--map-mist)" },
  { abbr: "VI", fillVar: "var(--map-clay)" },
  { abbr: "AS", fillVar: "var(--map-burgundy)" },
  { abbr: "MP", fillVar: "var(--map-slate)" },
];

export function USFlag({ width: w = 52, height: h = 28 }: { width?: number; height?: number }) {
  const stripeH = h / 13;
  const cantonW = w * 0.384;
  const cantonH = stripeH * 7;
  const starRows = [6, 5, 6, 5, 6, 5, 6, 5, 6] as const;
  const starRY = cantonH / 9;

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label="United States flag"
      className="block shrink-0 rounded-[2px] border border-[var(--ink)]"
    >
      {Array.from({ length: 13 }, (_, i) => (
        <rect
          key={i}
          x={0}
          y={i * stripeH}
          width={w}
          height={stripeH + 0.5}
          fill={i % 2 === 0 ? "var(--burgundy)" : "var(--paper)"}
        />
      ))}
      <rect x={0} y={0} width={cantonW} height={cantonH} fill="var(--navy)" />
      {starRows.map((cols, row) =>
        Array.from({ length: cols }, (_, col) => {
          const offset = cols === 5 ? cantonW / 12 : 0;
          const x = offset + (cantonW / (cols + 1)) * (col + 1);
          const y = starRY * (row + 0.5);
          return (
            <circle
              key={`${row}-${col}`}
              cx={x}
              cy={y}
              r={Math.min(w, h) * 0.028}
              fill="var(--paper)"
            />
          );
        }),
      )}
    </svg>
  );
}

interface USStateMapProps {
  selectedState?: string | null;
  onStateClick: (stateKey: string) => void;
}

export function USStateMap({ selectedState, onStateClick }: USStateMapProps) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const [hovered, setHovered] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const handleMouseEnter = useCallback((abbr: string) => () => setHovered(abbr), []);
  const handleMouseLeave = useCallback(() => setHovered(null), []);
  const handleClick = useCallback((abbr: string) => () => onStateClick(abbr), [onStateClick]);

  const active = hovered ?? selectedState ?? null;

  return (
    <div ref={wrapperRef} className="relative w-full">
      {/* Patchwork map frame */}
      <div className="relative rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--map-ocean)] shadow-[var(--shadow-card)]">
        <div className="overflow-hidden rounded-[calc(var(--radius-md)-2px)] leading-none">
          <ComposableMap
            projection="geoAlbersUsa"
            projectionConfig={{ scale: 880 }}
            width={800}
            height={490}
            style={{ width: "100%", height: "auto", display: "block" }}
          >
            <Geographies geography={GEO_URL}>
              {({ geographies }) =>
                geographies.map((geo) => {
                  const abbr = FIPS_TO_ABBR[geo.id as string];
                  if (!abbr) return null;
                  const fill = STATE_FILL_VAR[abbr] ?? "var(--map-slate)";
                  const isSelected = selectedState === abbr;
                  const isHov = hovered === abbr;
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      className="ctl-map-geo"
                      role="button"
                      tabIndex={0}
                      aria-label={STATE_NAMES[abbr] ?? abbr}
                      aria-pressed={isSelected}
                      onClick={handleClick(abbr)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onStateClick(abbr);
                        }
                      }}
                      onMouseEnter={handleMouseEnter(abbr)}
                      onMouseLeave={handleMouseLeave}
                      style={{
                        default: {
                          fill: isSelected ? "var(--sun)" : fill,
                          stroke: "var(--ink)",
                          strokeWidth: isSelected ? 1.6 : isHov ? 1.1 : 0.6,
                          outline: "none",
                          cursor: "pointer",
                        },
                        hover: {
                          fill: isSelected ? "var(--sun)" : fill,
                          stroke: "var(--ink)",
                          strokeWidth: 1.2,
                          outline: "none",
                          cursor: "pointer",
                        },
                        pressed: {
                          fill: "var(--sun)",
                          stroke: "var(--ink)",
                          strokeWidth: 1.8,
                          outline: "none",
                          cursor: "pointer",
                        },
                      }}
                    />
                  );
                })
              }
            </Geographies>
          </ComposableMap>
        </div>

        {/* Active / hovered state readout inside bottom-left */}
        <div
          aria-live="polite"
          aria-atomic="true"
          className="pointer-events-none absolute bottom-3 left-3"
        >
          {active && (
            <div className="rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--ink)] px-3 py-2 text-[var(--paper)]">
              <div className="font-display text-[length:var(--text-body)] italic leading-tight">
                {STATE_NAMES[active] ?? active}
              </div>
              <div className="ctl-label mt-0.5 text-[var(--on-dark-2)]">
                {t("map_hover_hint")}
              </div>
            </div>
          )}
        </div>

        {/* Alaska / Hawaii quick-select buttons */}
        <div className="absolute bottom-3 right-3 flex gap-1.5">
          {(["AK", "HI"] as const).map((abbr) => {
            const isSelected = selectedState === abbr;
            return (
              <button
                key={abbr}
                type="button"
                onClick={() => onStateClick(abbr)}
                aria-label={STATE_NAMES[abbr] ?? abbr}
                aria-pressed={isSelected}
                className={cn(
                  "min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-[var(--radius-sm)] border-2 border-[var(--ink)] px-2.5 font-mono text-[length:var(--text-label)] font-semibold cursor-pointer transition-colors duration-150",
                  isSelected
                    ? "bg-[var(--sun)] text-[var(--ink)]"
                    : "bg-[var(--ink)] text-[var(--paper)] hover:bg-[var(--navy)]",
                )}
              >
                {abbr}
              </button>
            );
          })}
        </div>
      </div>

      {/* DC & US Territories row */}
      <div className="mt-4">
        <div className="ctl-label mb-2 text-[var(--ink-2)]">{t("map_territories_label")}</div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {TERRITORY_INFO.map(({ abbr, fillVar }) => {
            const isSelected = selectedState === abbr;
            const name = STATE_NAMES[abbr] ?? abbr;
            return (
              <button
                key={abbr}
                type="button"
                onClick={() => onStateClick(abbr)}
                aria-pressed={isSelected}
                aria-label={`${name} (${abbr})`}
                className={cn(
                  "min-h-[44px] flex flex-col items-start rounded-[var(--radius-sm)] border-2 px-3 py-2.5 text-left cursor-pointer transition-colors duration-150",
                  isSelected
                    ? "border-[var(--ink)] bg-[var(--sun)] text-[var(--ink)] shadow-[var(--shadow-control)]"
                    : "border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--paper-2)]",
                )}
              >
                <span className="mb-1 flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 rounded-full border border-[var(--ink)]"
                    style={{ backgroundColor: fillVar }}
                  />
                  <span className="font-mono text-[length:var(--text-label)] font-bold tracking-[var(--tracking-label)]">
                    {abbr}
                  </span>
                </span>
                <span className="w-full truncate font-sans text-[length:var(--text-small)] text-[var(--ink-2)]">
                  {name}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
