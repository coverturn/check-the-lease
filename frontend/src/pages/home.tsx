import { useEffect } from "react";
import { useLocation } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import { USStateMap } from "@/components/USStateMap";
import { HeroLeaseMark } from "@/components/illustrations/HeroLeaseMark";
import { IconMapPin, IconUpload, IconWarning } from "@/components/icons/Icon";
import { Button, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { track } from "@/lib/analytics";

function readHeroVariant(): "sun" | "navy" {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("hero") === "navy") return "navy";
  } catch {
    /* ignore */
  }
  return "sun";
}

export default function Home() {
  const [, navigate] = useLocation();
  const { lang } = useLanguage();
  const t = useT(lang);
  const heroVariant = readHeroVariant();
  const isNavyHero = heroVariant === "navy";

  usePageMeta(
    lang === "es"
      ? "Check the Lease · Revisa tu contrato antes de firmar"
      : "Check the Lease · Check your lease before you sign",
    lang === "es"
      ? "Leemos tu contrato y te mostramos qué puede ser riesgoso con las reglas de tu estado. Gratis y sin cuenta."
      : "We read your lease and show you what looks risky using your state's rules. Free, no account, not stored.",
  );

  useEffect(() => {
    track("landed", { page: "/", language: lang });
  }, [lang]);

  const handleStateTap = (code: string) => {
    navigate(`/states/${code.toLowerCase()}`);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* ═══════════════ SCREEN 1: FULL-BLEED BOLD HERO (<= 25 words) ═══════════════ */}
        <section
          aria-labelledby="hero-heading"
          data-surface={isNavyHero ? "dark" : "light"}
          className={
            isNavyHero
              ? "flex min-h-[calc(100svh-var(--nav-height))] items-center border-b-2 border-[var(--ink)] bg-[var(--navy)] py-8 sm:py-12 text-[var(--on-dark)]"
              : "flex min-h-[calc(100svh-var(--nav-height))] items-center border-b-2 border-[var(--ink)] bg-[var(--sun)] py-8 sm:py-12 text-[var(--ink)]"
          }
        >
          <div className="ctl-container flex flex-col items-center text-center">
            <HeroLeaseMark className="mb-5 h-[126px] w-[152px] sm:mb-6 sm:h-[156px] sm:w-[188px]" />

            <h1
              id="hero-heading"
              className={
                isNavyHero
                  ? "ctl-display m-0 max-w-2xl text-[var(--on-dark)]"
                  : "ctl-display m-0 max-w-2xl text-[var(--ink)]"
              }
            >
              {t("home_h1_line1")}
              <br />
              <em
                className={
                  isNavyHero
                    ? "italic text-[var(--sun)]"
                    : "italic text-[var(--navy)]"
                }
              >
                {t("home_h1_line2")}
              </em>
            </h1>

            <p
              className={
                isNavyHero
                  ? "ctl-lead m-0 mt-5 max-w-md text-[var(--on-dark-2)]"
                  : "ctl-lead m-0 mt-5 max-w-md text-[var(--ink)]"
              }
            >
              {t("home_lead")}
            </p>

            <div className="mt-8">
              <Button
                href="/check"
                variant={isNavyHero ? "onDark" : "primary"}
                size="lg"
                className={
                  isNavyHero
                    ? "bg-[var(--sun)] text-[var(--ink)] hover:bg-[var(--paper)] px-9 py-4 text-[length:var(--text-lead)]"
                    : "px-9 py-4 text-[length:var(--text-lead)]"
                }
              >
                {t("home_cta")}
              </Button>
            </div>

            <p
              className={
                isNavyHero
                  ? "ctl-small m-0 mt-5 font-medium text-[var(--on-dark-2)]"
                  : "ctl-small m-0 mt-5 font-medium text-[var(--ink)]"
              }
            >
              {t("home_quiet")}
            </p>
          </div>
        </section>

        {/* ═══════════════ SCREEN 2: HOW IT WORKS (3 STEPS, FULL-BLEED CONTRASTING COLOUR) ═══════════════ */}
        <section
          aria-labelledby="how-heading"
          data-surface="dark"
          className={
            isNavyHero
              ? "flex min-h-[calc(100svh-var(--nav-height))] items-center border-b-2 border-[var(--ink)] bg-[var(--forest)] py-14 text-[var(--on-dark)]"
              : "flex min-h-[calc(100svh-var(--nav-height))] items-center border-b-2 border-[var(--ink)] bg-[var(--navy)] py-14 text-[var(--on-dark)]"
          }
        >
          <div className="ctl-container">
            <h2
              id="how-heading"
              className="ctl-h2 m-0 mb-10 text-center text-[var(--on-dark)]"
            >
              {t("home_how_heading")}
            </h2>

            <ol className="m-0 grid list-none grid-cols-1 gap-6 p-0 md:grid-cols-3">
              {[
                { n: "1", title: t("home_step1_title"), Icon: IconMapPin },
                { n: "2", title: t("home_step2_title"), Icon: IconUpload },
                { n: "3", title: t("home_step3_title"), Icon: IconWarning },
              ].map(({ n, title, Icon }) => (
                <li
                  key={n}
                  className="flex flex-col items-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-7 text-center text-[var(--ink)] shadow-[var(--shadow-card)]"
                >
                  <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--sun)]">
                    <Icon size={36} aria-hidden={true} />
                  </div>
                  <span className="ctl-label mb-1 text-[var(--action)]">{n}</span>
                  <h3 className="ctl-h3 m-0 text-[var(--ink)]">{title}</h3>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ═══════════════ SCREEN 3: THE MAP (FULL-BLEED PAPER, NO RULES PANEL) ═══════════════ */}
        <section
          id="state-coverage"
          aria-labelledby="map-heading"
          className="bg-[var(--paper)] py-14 sm:py-20"
        >
          <div className="ctl-container">
            <div className="mb-8 text-center">
              <h2 id="map-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
                {t("home_map_heading")}
              </h2>
              <p className="ctl-lead m-0 text-[var(--ink-2)]">{t("home_map_sub")}</p>
            </div>

            <div className="mx-auto max-w-4xl">
              <USStateMap onStateClick={handleStateTap} />
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
