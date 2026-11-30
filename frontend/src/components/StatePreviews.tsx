import { useState, useCallback, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { getStateByCode, STATE_TOTALS } from "@/lib/states";
import { USStateMap, USFlag } from "./USStateMap";
import { Button, Card, CitationChip } from "@/components/ds";

export interface StatePreviewsProps {
  selectedState?: string;
  onSelectState?: (code: string) => void;
  onUseStateForScan?: (code: string) => void;
}

export function StatePreviews({
  selectedState,
  onSelectState,
  onUseStateForScan,
}: StatePreviewsProps) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const [activeCode, setActiveCode] = useState<string>(selectedState || "CA");

  useEffect(() => {
    if (selectedState) {
      setActiveCode(selectedState);
    }
  }, [selectedState]);

  const handleMapClick = useCallback(
    (abbr: string) => {
      const found = getStateByCode(abbr);
      if (!found) return;
      setActiveCode(found.code);
      onSelectState?.(found.code);
    },
    [onSelectState],
  );

  const stateData = getStateByCode(activeCode);

  return (
    <section
      id="state-coverage"
      aria-labelledby="state-preview-heading"
      className="py-[var(--section-gap)]"
    >
      <div className="ctl-container">
        <div className="mb-8 max-w-2xl">
          <div className="mb-3 flex items-center gap-3">
            <USFlag width={52} height={28} />
            <span className="ctl-label text-[var(--action)]">
              {t("map_eyebrow")} · {STATE_TOTALS.rules}{" "}
              {lang === "es" ? "reglas" : "rules"}
            </span>
          </div>
          <h2 id="state-preview-heading" className="ctl-h2 m-0 mb-3 text-[var(--ink)]">
            {t("map_heading_1")}{" "}
            <em className="italic text-[var(--ink-2)]">{t("map_heading_2")}</em>
          </h2>
          <p className="ctl-body m-0 text-[var(--ink-2)]">{t("map_desc")}</p>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <USStateMap selectedState={activeCode} onStateClick={handleMapClick} />
          </div>

          <div className="lg:col-span-5">
            {stateData && (
              <Card padding="lg" shadow="ink" aria-live="polite">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-quiet)] pb-4">
                  <div>
                    <div className="ctl-label text-[var(--action)]">
                      {stateData.isTerritory
                        ? lang === "es"
                          ? "Territorio"
                          : "Territory"
                        : lang === "es"
                          ? "Estado"
                          : "State"}{" "}
                      · {stateData.code}
                    </div>
                    <h3 className="ctl-h3 m-0 mt-1 text-[var(--ink)]">{stateData.name}</h3>
                  </div>
                  <div className="ctl-label text-[var(--ink-2)]">
                    {stateData.rights.length} {lang === "es" ? "reglas" : "rules"} ·{" "}
                    {stateData.legalAid.length} {lang === "es" ? "asistencia" : "legal aid"}
                  </div>
                </div>

                <ul className="m-0 mb-5 flex list-none flex-col gap-3 p-0">
                  {stateData.rights.slice(0, 3).map((rule, idx) => (
                    <li
                      key={idx}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-quiet)] bg-[var(--paper-2)] p-3.5"
                    >
                      <p className="ctl-small m-0 mb-2 text-[var(--ink)]">{rule.text}</p>
                      {rule.citation && <CitationChip citation={rule.citation} />}
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap gap-3">
                  <Button
                    href={`/states/${stateData.code.toLowerCase()}`}
                    variant="secondary"
                    size="md"
                  >
                    {t("map_open_guide")}
                  </Button>
                  {onUseStateForScan && (
                    <Button
                      variant="link"
                      onClick={() => onUseStateForScan(stateData.code)}
                    >
                      {t("map_use_state")}
                    </Button>
                  )}
                </div>
              </Card>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
