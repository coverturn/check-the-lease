import { useState, useRef, useCallback } from "react";
import { ComposableMap, Geographies, Geography } from "react-simple-maps";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { getPlaceCoverageStatus } from "@/lib/coverage";
import { getStateColorTheme } from "@/lib/state-colors";
import { getSpanishStateName } from "@/lib/state-names";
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

const TERRITORY_CODES = ["DC", "PR", "GU", "VI", "AS", "MP"] as const;

export function USFlag({
  width: w = 52,
  height: h = 28,
  lang = "en",
}: {
  width?: number;
  height?: number;
  lang?: "en" | "es";
}) {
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
      aria-label={lang === "es" ? "Bandera de Estados Unidos" : "United States flag"}
      className="block shrink-0 rounded-none border border-[var(--ink)]"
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
  /** Stretch edge-to-edge and fill more vertical height on phone screens */
  fullBleedMobile?: boolean;
  /** Render the map at about half height (used on Home) */
  compact?: boolean;
  /** Optional anchor id placed after the map for the Skip the map link */
  afterMapId?: string;
}

export function USStateMap({
  selectedState,
  onStateClick,
  fullBleedMobile = false,
  compact = false,
  afterMapId = "after-map",
}: USStateMapProps) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const [hovered, setHovered] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const handleMouseEnter = useCallback((abbr: string) => () => setHovered(abbr), []);
  const handleMouseLeave = useCallback(() => setHovered(null), []);
  const handleClick = useCallback((abbr: string) => () => onStateClick(abbr), [onStateClick]);

  const active = hovered ?? selectedState ?? null;
  const labelFor = (abbr: string) =>
    lang === "es" ? getSpanishStateName(abbr) || STATE_NAMES[abbr] || abbr : STATE_NAMES[abbr] || abbr;
  const statusLabelFor = (abbr: string) =>
    getPlaceCoverageStatus(abbr) === "confirmed"
      ? t("coverage_status_confirmed")
      : t("coverage_status_checking");

  return (
    <div ref={wrapperRef} className="relative w-full">
      <a
        href={`#${afterMapId}`}
        className="sr-only focus:not-sr-only focus:mb-3 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-[var(--radius-sm)] focus:border-2 focus:border-[var(--ink)] focus:bg-[var(--sun)] focus:px-4 focus:font-sans focus:text-[length:var(--text-small)] focus:font-semibold focus:text-[var(--ink)]"
      >
        {lang === "es" ? "Saltar el mapa" : "Skip the map"}
      </a>

      {/* Visible status legend (colour + border style + symbol + text) */}
      <div
        data-testid="map-status-legend"
        role="group"
        aria-label={t("map_legend_label")}
        className={cn(
          "mb-3 flex flex-wrap items-center gap-x-5 gap-y-2",
          fullBleedMobile && "px-4 sm:px-0",
        )}
      >
        <span className="inline-flex items-center gap-2 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)]">
          <span
            aria-hidden="true"
            className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-sm)] border-2 border-solid border-[var(--ink)] bg-[var(--sun)] font-mono text-[11px] font-bold leading-none text-[var(--ink)]"
          >
            ✓
          </span>
          <span>{t("coverage_status_confirmed")}</span>
        </span>
        <span className="inline-flex items-center gap-2 font-sans text-[length:var(--text-small)] font-medium text-[var(--ink-2)]">
          <span
            aria-hidden="true"
            className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-sm)] border-2 border-dashed border-[var(--ink)] bg-[var(--paper-2)] font-mono text-[11px] font-bold leading-none text-[var(--ink)]"
          >
            ·
          </span>
          <span>{t("coverage_status_checking")}</span>
        </span>
      </div>

      <div
        className={cn(
          "relative border-2 border-[var(--ink)] bg-[var(--map-ocean)]",
          fullBleedMobile
            ? "flex min-h-[48svh] items-center rounded-none border-x-0 sm:block sm:min-h-0 sm:rounded-[var(--radius-md)] sm:border-x-2"
            : "rounded-[var(--radius-md)]",
        )}
      >
        <div
          className={cn(
            "w-full overflow-hidden leading-none",
            compact
              ? "mx-auto max-w-lg pt-2 pb-14 sm:py-2 rounded-[calc(var(--radius-md)-2px)]"
              : fullBleedMobile
                ? "py-6 sm:py-0 sm:rounded-[calc(var(--radius-md)-2px)]"
                : "rounded-[calc(var(--radius-md)-2px)]",
          )}
        >
          <ComposableMap
            projection="geoAlbersUsa"
            projectionConfig={{ scale: 990 }}
            width={780}
            height={470}
            style={{
              width: "100%",
              height: "auto",
              maxHeight: compact ? "240px" : undefined,
              display: "block",
            }}
          >
            <Geographies geography={GEO_URL}>
              {({ geographies }) =>
                geographies.map((geo) => {
                  const abbr = FIPS_TO_ABBR[geo.id as string];
                  if (!abbr) return null;
                  const status = getPlaceCoverageStatus(abbr);
                  const isConfirmed = status === "confirmed";
                  const fill = isConfirmed ? getStateColorTheme(abbr).bgVar : "var(--paper-2)";
                  const isSelected = selectedState === abbr;
                  const isHov = hovered === abbr;
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      className="ctl-map-geo"
                      data-coverage-status={status}
                      role="button"
                      tabIndex={0}
                      aria-label={`${abbr} · ${labelFor(abbr)} · ${statusLabelFor(abbr)}`}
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
                          strokeWidth: isSelected ? 1.8 : isConfirmed ? (isHov ? 1.8 : 1.4) : isHov ? 1.2 : 0.8,
                          strokeDasharray: isConfirmed || isSelected ? undefined : "3 2",
                          cursor: "pointer",
                        },
                        hover: {
                          fill: isSelected ? "var(--sun)" : isConfirmed ? fill : "var(--paper)",
                          stroke: "var(--ink)",
                          strokeWidth: isConfirmed ? 1.8 : 1.3,
                          strokeDasharray: isConfirmed || isSelected ? undefined : "3 2",
                          cursor: "pointer",
                        },
                        pressed: {
                          fill: "var(--sun)",
                          stroke: "var(--ink)",
                          strokeWidth: 1.8,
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

        {/* Active / hovered state label inside bottom-left */}
        <div
          aria-live="polite"
          aria-atomic="true"
          className="pointer-events-none absolute bottom-3 left-3 hidden sm:block"
        >
          {active && (
            <div className="rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--ink)] px-3 py-2 text-[var(--paper)]">
              <div className="font-display text-[length:var(--text-body)] italic leading-tight">
                {labelFor(active)}
              </div>
              <div className="ctl-label mt-0.5 text-[var(--sun)]">
                {getPlaceCoverageStatus(active) === "confirmed" ? "✓ " : ""}
                {statusLabelFor(active)}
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
            const isConfirmed = getPlaceCoverageStatus(abbr) === "confirmed";
            return (
              <button
                key={abbr}
                type="button"
                onClick={() => onStateClick(abbr)}
                aria-label={`${abbr} · ${labelFor(abbr)} · ${statusLabelFor(abbr)}`}
                aria-pressed={isSelected}
                data-coverage-status={isConfirmed ? "confirmed" : "being_checked"}
                className={cn(
                  "min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] px-2.5 font-mono text-[length:var(--text-label)] font-semibold cursor-pointer transition-colors duration-150",
                  !isConfirmed && !isSelected && "border-dashed",
                  isSelected
                    ? "bg-[var(--sun)] text-[var(--ink)]"
                    : isConfirmed
                      ? "bg-[var(--navy)] text-[var(--paper)] hover:bg-[var(--ink)]"
                      : "bg-[var(--ink)] text-[var(--paper)] hover:bg-[var(--navy)]",
                )}
              >
                {isConfirmed && <span aria-hidden="true">✓</span>}
                {abbr}
              </button>
            );
          })}
        </div>
      </div>

      {/* Territories wrapped cleanly so none are cut off */}
      <div id={afterMapId} className={cn("mt-4", fullBleedMobile && "px-4 sm:px-0")}>
        <div className="ctl-label mb-2 text-[var(--ink-2)]">{t("map_territories_label")}</div>

        <div className="flex flex-wrap gap-2">
          {TERRITORY_CODES.map((abbr) => {
            const isSelected = selectedState === abbr;
            const isConfirmed = getPlaceCoverageStatus(abbr) === "confirmed";
            const name = labelFor(abbr);
            const fillVar = getStateColorTheme(abbr).bgVar;
            return (
              <button
                key={abbr}
                type="button"
                onClick={() => onStateClick(abbr)}
                aria-pressed={isSelected}
                data-coverage-status={isConfirmed ? "confirmed" : "being_checked"}
                className={cn(
                  "ctl-pressable min-h-[44px] inline-flex items-center gap-2 rounded-[var(--radius-pill)] border-2 px-3.5 py-2 text-left cursor-pointer transition-colors duration-150",
                  !isConfirmed && !isSelected && "border-dashed",
                  isSelected
                    ? "border-[var(--ink)] bg-[var(--sun)] text-[var(--ink)] shadow-[var(--shadow-control)]"
                    : "border-[var(--ink)] bg-[var(--paper)] text-[var(--ink)] shadow-[var(--shadow-control)] hover:bg-[var(--paper-2)]",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold leading-none",
                    isConfirmed
                      ? "border-solid border-[var(--ink)] text-[var(--ink)]"
                      : "border-dashed border-[var(--ink)] bg-[var(--paper-2)] text-[var(--ink)]",
                  )}
                  style={isConfirmed ? { backgroundColor: fillVar } : undefined}
                >
                  {isConfirmed ? "✓" : "·"}
                </span>
                <span className="font-mono text-[length:var(--text-label)] font-bold">
                  {abbr}
                </span>{" "}
                <span className="font-sans text-[length:var(--text-small)] font-medium">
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
