import { useEffect, useId, useState } from "react";
import { Link, useRoute } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import {
  AskPanel,
  Button,
  Card,
  EmptyState,
  Footer,
  Nav,
  Notice,
} from "@/components/ds";
import { RuleLawDetails } from "@/components/ds/RuleLawDetails";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { getPlaceCoverage } from "@/lib/coverage";
import { getApiMode } from "@/lib/api";
import { FEATURE_FLAGS } from "@/lib/feature-flags";
import { getStateByCode, getStateDisplayName, type StateRule } from "@/lib/states";
import {
  formatRuleDate,
  getRuleReviewDate,
  getRuleShortDisplay,
  isShowUnconfirmedEnabled,
} from "@/lib/rule-loader";
import { getStateColorTheme } from "@/lib/state-colors";
import { track } from "@/lib/analytics";

// The housing programme entries have not been fact-checked (an independent audit found
// wrong and out-of-date entries), so they stay hidden until each one is checked.
const SHOW_HOUSING_PROGRAMS = false;

function StateRuleCard({
  rule,
  index,
  fallbackLastChecked,
}: {
  rule: StateRule;
  index: number;
  fallbackLastChecked?: string | null;
}) {
  const { lang } = useLanguage();
  const t = useT(lang);
  const [lawOpen, setLawOpen] = useState(false);
  const lawPanelId = useId();

  const shortDisplay = getRuleShortDisplay(rule, lang);
  const hasLawPanel = Boolean(
    rule.citation ||
      rule.full ||
      (rule.quotes && rule.quotes.length > 0) ||
      rule.sourceUrl,
  );
  const isConfirmed = Boolean(rule.fromAuditedFile && rule.status === "confirmed");
  const rawCheckedDate = isConfirmed ? rule.lastChecked ?? fallbackLastChecked : null;
  const formattedRuleDate = isConfirmed ? formatRuleDate(rawCheckedDate, lang) : null;
  const rawReviewDate = getRuleReviewDate(rule);
  const formattedReviewDate = formatRuleDate(rawReviewDate, lang);
  const isProvisional = isConfirmed && rule.approvalStage === "provisional";
  const isFinalConfirmed = isConfirmed && !isProvisional;

  const statusBadge = isFinalConfirmed
    ? {
        label: t("state_rule_checked"),
        showTick: true,
        classes:
          "ctl-label inline-flex items-center gap-1 rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--sun)] px-2 py-0.5 text-[var(--ink)]",
      }
    : isProvisional
      ? {
          label: t("state_rule_provisional_badge"),
          showTick: false,
          classes:
            "ctl-label inline-flex items-center gap-1 rounded-[var(--radius-pill)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-2 py-0.5 text-[var(--ink)]",
        }
      : rule.status === "retired"
        ? {
            label: t("state_rule_retired"),
            showTick: false,
            classes:
              "ctl-label inline-flex items-center gap-1 rounded-[var(--radius-pill)] border-2 border-[var(--burgundy)] bg-[var(--tint-burgundy)] px-2 py-0.5 text-[var(--burgundy)]",
          }
        : {
            label: t("state_rule_unchecked"),
            showTick: false,
            classes:
              "ctl-label inline-flex items-center gap-1 rounded-[var(--radius-pill)] border-2 border-[var(--ink-2)] bg-transparent px-2 py-0.5 text-[var(--ink-2)]",
          };

  return (
    <Card padding="md" shadow="none" className="flex flex-col justify-between gap-3">
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <span className="ctl-label text-[var(--ink-2)]">
            {String(index + 1).padStart(2, "0")}
          </span>
          <span data-testid="rule-check-status" className={statusBadge.classes}>
            {statusBadge.showTick && <span aria-hidden="true">✓</span>}
            {statusBadge.label}
          </span>
        </div>
        <p
          lang={shortDisplay.isEnglishFallback ? "en" : undefined}
          className="ctl-body m-0 text-[var(--ink)]"
        >
          {shortDisplay.text}
        </p>
        {isProvisional && (
          <p data-testid="rule-provisional-note" className="ctl-small m-0 mt-2 text-[var(--ink-2)]">
            {t("state_rule_provisional_note")}
          </p>
        )}
        {formattedRuleDate && (
          <p data-testid="rule-last-checked" className="ctl-small m-0 mt-2 text-[var(--ink-2)]">
            {lang === "es"
              ? `${t("rule_last_checked")}: ${formattedRuleDate}`
              : `${t("rule_last_checked")} ${formattedRuleDate}`}
          </p>
        )}
        {formattedReviewDate && (
          <p data-testid="rule-review-date" className="ctl-small m-0 mt-1 text-[var(--ink-2)]">
            {t("rule_changes_on").replace("{date}", formattedReviewDate)}
          </p>
        )}
      </div>

      {hasLawPanel && (
        <div>
          <button
            type="button"
            onClick={() => setLawOpen((v) => !v)}
            aria-expanded={lawOpen}
            aria-controls={lawPanelId}
            className="min-h-[44px] inline-flex items-center gap-1.5 bg-transparent border-0 p-0 font-sans text-[length:var(--text-small)] font-semibold text-[var(--action)] underline underline-offset-4 cursor-pointer"
          >
            <span>{lawOpen ? t("citation_hide_rule") : t("citation_view_rule")}</span>
          </button>

          {lawOpen && (
            <div id={lawPanelId}>
              <RuleLawDetails
                fullRule={rule.full}
                fullRuleEs={rule.fullEs}
                citation={rule.citation}
                quotes={rule.quotes}
                sourceUrl={rule.sourceUrl}
                lastChecked={rawCheckedDate ?? undefined}
                reviewBy={rawReviewDate ?? undefined}
                className="mt-2"
              />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default function StateDetailPage() {
  const [, params] = useRoute("/states/:code");
  const rawCode = params?.code ?? "";
  const state = getStateByCode(rawCode);

  const { lang } = useLanguage();
  const t = useT(lang);
  const [showAllRules, setShowAllRules] = useState(false);

  const displayName = state ? getStateDisplayName(state.code, lang) : "";

  usePageMeta(
    state
      ? t("meta_state_title").replace("{place}", displayName)
      : t("meta_state_not_found_title"),
    state
      ? t("meta_state_desc").replace("{place}", displayName)
      : t("states_lead"),
    {
      path: state ? `/states/${state.code.toLowerCase()}` : "/states",
      lang,
      pageType: "states",
      breadcrumbs: state
        ? [
            { name: "Check the Lease", path: "/" },
            { name: t("states_title"), path: "/states" },
            { name: displayName, path: `/states/${state.code.toLowerCase()}` },
          ]
        : [
            { name: "Check the Lease", path: "/" },
            { name: t("states_title"), path: "/states" },
          ],
    },
  );

  useEffect(() => {
    setShowAllRules(false);
    if (state) {
      track("state_page_viewed", { state: state.code, language: lang });
    }
  }, [state?.code, lang]);

  if (!state) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        <SkipLink />
        <Nav />
        <main id="main" className="ctl-container flex flex-1 items-center justify-center py-16">
          <EmptyState
            headingLevel={1}
            title={t("state_not_found_title")}
            body={t("state_not_found_body")}
            actionLabel={t("state_back_all")}
            actionHref="/states"
          />
        </main>
        <Footer />
      </div>
    );
  }

  const theme = getStateColorTheme(state.code);
  const isDark = theme.surface === "dark";
  const showUnconfirmed = isShowUnconfirmedEnabled();
  const placeCoverage = getPlaceCoverage(state.code);
  const confirmedCount = state.hasAuditedFile
    ? state.allRights.filter((r) => r.status === "confirmed").length
    : placeCoverage.confirmed;
  const isZeroConfirmed = confirmedCount === 0;
  const hideRuleList = isZeroConfirmed && !showUnconfirmed;
  const displayRules = hideRuleList ? [] : state.rights;
  const visibleRules = showAllRules ? displayRules : displayRules.slice(0, 5);
  const hasMoreRules = displayRules.length > 5;
  const rawPlaceLastChecked = state.hasAuditedFile
    ? state.lastChecked ?? placeCoverage.last_checked
    : placeCoverage.last_checked ?? state.lastChecked;
  const formattedLastChecked =
    formatRuleDate(rawPlaceLastChecked, lang) ?? (state.lawCheck ? state.lawCheck.date[lang] : null);
  const legalHelpHref = state.legalAid.length > 0 ? "#legalaid-heading" : "/states#national-help-heading";

  const checkLabel =
    lang === "es"
      ? `Revisar un contrato de ${displayName}`
      : `Check a ${displayName} lease`;

  const subtitle =
    !isZeroConfirmed
      ? lang === "es"
        ? `Ve las reglas principales para inquilinos en ${displayName}.`
        : `See the main renter rules in ${displayName}.`
      : lang === "es"
        ? `Guía inicial de reglas para inquilinos en ${displayName}.`
        : `Early guide to renter rules in ${displayName}.`;

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Screen 1: Full-bleed header in the state's OWN map colour + giant two-letter monogram */}
        <section
          data-surface={isDark ? "dark" : "light"}
          aria-labelledby="state-heading"
          style={{ backgroundColor: theme.bgVar }}
          className={
            isDark
              ? "relative overflow-hidden border-b-2 border-[var(--ink)] py-14 text-[var(--on-dark)] sm:py-20"
              : "relative overflow-hidden border-b-2 border-[var(--ink)] py-14 text-[var(--ink)] sm:py-20"
          }
        >
          <div className="ctl-container relative flex items-center justify-between gap-6">
            <div className="relative z-10 max-w-2xl">
              <div className="mb-4">
                <Link
                  href="/states"
                  className={
                    isDark
                      ? "inline-flex min-h-[44px] items-center gap-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--on-dark)] underline underline-offset-4"
                      : "inline-flex min-h-[44px] items-center gap-1.5 font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] underline underline-offset-4"
                  }
                >
                  ← {t("state_back_all")}
                </Link>
              </div>

              <h1
                id="state-heading"
                className={
                  isDark
                    ? "ctl-display m-0 mb-3 text-[var(--on-dark)]"
                    : "ctl-display m-0 mb-3 text-[var(--ink)]"
                }
              >
                {displayName}
              </h1>

              <p
                className={
                  isDark
                    ? "ctl-lead m-0 mb-8 max-w-xl text-[var(--on-dark-2)]"
                    : "ctl-lead m-0 mb-8 max-w-xl text-[var(--ink)]"
                }
              >
                {subtitle}
              </p>

              {/* High-contrast cream/yellow CTA on state map colours (avoids dark green on sage) */}
              <Button
                href={`/check?state=${state.code}`}
                variant={isDark ? "onDark" : "secondary"}
                size="lg"
                className={
                  isDark
                    ? "bg-[var(--sun)] text-[var(--ink)] hover:bg-[var(--paper)]"
                    : "bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--sun)]"
                }
              >
                {checkLabel}
              </Button>
            </div>

            <svg
              aria-hidden="true"
              focusable="false"
              viewBox="0 0 220 150"
              className="pointer-events-none hidden h-[clamp(6.5rem,13vw,10rem)] w-auto shrink-0 select-none sm:block"
            >
              <text
                x="110"
                y="120"
                textAnchor="middle"
                fontFamily="Fraunces, Georgia, serif"
                fontSize="132"
                fontWeight="600"
                letterSpacing="-6"
                fill={isDark ? "var(--on-dark)" : "var(--ink)"}
                fillOpacity={isDark ? 0.2 : 0.15}
              >
                {state.code}
              </text>
            </svg>
          </div>
        </section>

        {/* Rules: show 5, then "Show all rules", law behind "See the law" */}
        <section aria-labelledby="rules-heading" className="bg-[var(--paper)] py-12 sm:py-16">
          <div className="ctl-container">
            <h2 id="rules-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
              {hideRuleList
                ? t("state_rules_heading")
                : `${t("state_rules_heading")} (${displayRules.length})`}
            </h2>
            {!showUnconfirmed ? (
              !hideRuleList && displayRules.length > 0 ? (
                <div className="mb-6 flex flex-col items-start gap-1.5">
                  <p
                    data-testid="law-check-status"
                    className="ctl-small m-0 inline-flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-3 py-2 font-semibold text-[var(--ink)]"
                  >
                    <span aria-hidden="true">✓</span>
                    <span>
                      {displayRules.length === 1
                        ? t("state_confirmed_only_one")
                        : t("state_confirmed_only_count").replace(
                            "{count}",
                            String(displayRules.length),
                          )}
                    </span>
                    {formattedLastChecked && (
                      <span>
                        · {t("rule_last_checked")}: {formattedLastChecked}
                      </span>
                    )}
                  </p>
                </div>
              ) : (
                <div
                  data-testid="law-check-status"
                  role="note"
                  className="mb-6 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-4 py-4 text-[var(--ink)]"
                >
                  <p className="ctl-body m-0 font-semibold">
                    {t("state_confirmed_none").replace("{place}", displayName)}
                  </p>
                  <p className="m-0 mt-2">
                    <a
                      href={legalHelpHref}
                      className="inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] font-semibold text-[var(--action)] underline underline-offset-4"
                    >
                      {t("state_see_legal_help")} →
                    </a>
                  </p>
                </div>
              )
            ) : state.hasAuditedFile && state.lawCheck && !isZeroConfirmed ? (
              <div className="mb-6 flex flex-col items-start gap-1.5">
                <p
                  data-testid="law-check-status"
                  className="ctl-small m-0 inline-flex items-center gap-2 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--paper-2)] px-3 py-2 font-semibold text-[var(--ink)]"
                >
                  {state.lawCheck.checkedCount === state.lawCheck.totalCount && (
                    <span aria-hidden="true">✓</span>
                  )}
                  {`${t("state_law_checked_count")
                    .replace("{checked}", String(state.lawCheck.checkedCount))
                    .replace("{total}", String(state.lawCheck.totalCount))} · ${state.lawCheck.date[lang]}`}
                </p>
                <p className="ctl-small m-0 text-[var(--ink-2)]">
                  {lang === "es"
                    ? `Comparado por nosotros con el texto de la ley el ${state.lawCheck.date.es}. No revisado por un abogado.`
                    : `Compared by us with the law's text on ${state.lawCheck.date.en}. Not reviewed by a lawyer.`}
                </p>
              </div>
            ) : (
              <div
                data-testid="law-check-status"
                role="note"
                className="mb-6 rounded-[var(--radius-sm)] border-2 border-[var(--ink)] bg-[var(--sun)] px-4 py-3 text-[var(--ink)]"
              >
                <p className="ctl-body m-0 font-semibold">
                  <span aria-hidden="true">! </span>
                  {t("state_law_unchecked_title")}
                </p>
                <p className="ctl-small m-0 mt-1">{t("state_law_unchecked")}</p>
                <p className="m-0 mt-1">
                  <a
                    href={legalHelpHref}
                    className="inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] underline underline-offset-4"
                  >
                    {t("state_see_legal_help")} →
                  </a>
                </p>
              </div>
            )}
            {!hideRuleList && lang === "es" && !displayRules.every((r) => Boolean(r.plain)) && (
              <p className="ctl-small m-0 -mt-4 mb-6 text-[var(--ink-2)]">
                Las citas y resúmenes originales de cada estado se muestran en inglés.
              </p>
            )}

            {visibleRules.length > 0 && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {visibleRules.map((rule, idx) => (
                  <StateRuleCard
                    key={rule.id ?? idx}
                    rule={rule}
                    index={idx}
                    fallbackLastChecked={rawPlaceLastChecked}
                  />
                ))}
              </div>
            )}

            {hasMoreRules && (
              <div className="mt-6">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => setShowAllRules((v) => !v)}
                  aria-expanded={showAllRules}
                >
                  {showAllRules
                    ? t("state_show_less")
                    : t("state_show_more").replace(
                        "{count}",
                        String(displayRules.length - visibleRules.length),
                      )}
                </Button>
              </div>
            )}
          </div>
        </section>

        {/* Two short lists: Free legal help & Housing help */}
        {(state.legalAid.length > 0 || state.programs.length > 0) && (
          <section
            aria-label={t("state_legalaid_heading")}
            className="border-y-2 border-[var(--ink)] bg-[var(--paper-2)] py-12 sm:py-16"
          >
            <div className="ctl-container grid grid-cols-1 gap-10 lg:grid-cols-2">
              {state.legalAid.length > 0 && (
                <div>
                  <h2 id="legalaid-heading" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                    {t("state_legalaid_heading")}
                  </h2>
                  <ul className="m-0 flex list-none flex-col gap-3 p-0">
                    {state.legalAid.map((org) => (
                      <li key={org.name}>
                        <a
                          href={org.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ctl-card-interactive block rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-4 text-[var(--ink)] no-underline shadow-[var(--shadow-control)]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span
                              lang={lang === "es" ? "en" : undefined}
                              className="font-display text-[length:var(--text-lead)] font-medium text-[var(--ink)]"
                            >
                              {org.name}
                            </span>
                            <span aria-hidden="true" className="font-mono text-[var(--action)]">
                              ↗
                            </span>
                          </div>
                          <p lang={lang === "es" ? "en" : undefined} className="ctl-small m-0 mt-1 text-[var(--ink-2)]">
                            {org.desc}
                          </p>
                          <span className="sr-only">
                            {lang === "es" ? " (se abre en una nueva pestaña)" : " (opens in a new tab)"}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {SHOW_HOUSING_PROGRAMS && state.programs.length > 0 && (
                <div>
                  <h2 id="programs-heading" className="ctl-h2 m-0 mb-5 text-[var(--ink)]">
                    {t("state_programs_heading")}
                  </h2>
                  <ul className="m-0 flex list-none flex-col gap-3 p-0">
                    {state.programs.slice(0, 5).map((prog, idx) => (
                      <li key={`${prog.name}-${idx}`}>
                        <Card padding="sm" shadow="ink">
                          <div className="font-display text-[length:var(--text-lead)] font-medium text-[var(--ink)]">
                            {prog.name}
                          </div>
                          <div className="ctl-small mt-0.5 italic text-[var(--ink-2)]">
                            {prog.org}
                          </div>
                          <p className="ctl-small m-0 mt-2 text-[var(--ink)]">{prog.what}</p>
                        </Card>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Notice (and AskPanel behind liveAsk flag until live answers exist) */}
        <section
          aria-label={
            FEATURE_FLAGS.liveAsk && getApiMode() === "live"
              ? lang === "es"
                ? `Pregunta sobre las reglas de ${displayName}`
                : `Ask about ${displayName} renter rules`
              : t("notice_title")
          }
          className="bg-[var(--paper)] py-12 sm:py-16"
        >
          <div className="ctl-container flex flex-col gap-8">
            {FEATURE_FLAGS.liveAsk && getApiMode() === "live" ? (
              <AskPanel
                stateCode={state.code}
                stateName={displayName}
                heading={
                  lang === "es"
                    ? `Pregunta sobre las reglas de ${displayName}`
                    : `Ask about ${displayName} renter rules`
                }
              />
            ) : null}
            <Notice />
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
