import { useEffect } from "react";
import { useLocation } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import { USStateMap } from "@/components/USStateMap";
import { HeroLeaseMark } from "@/components/illustrations/HeroLeaseMark";
import { IconMapPin, IconUpload, IconWarning } from "@/components/icons/Icon";
import { Button } from "@/components/ds/Button";
import { Footer } from "@/components/ds/Footer";
import { Nav } from "@/components/ds/Nav";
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
          <div className="ctl-container grid grid-cols-1 items-center gap-8 text-center lg:grid-cols-[1.15fr_0.85fr] lg:gap-12 lg:text-left">
            <div className="flex flex-col items-center lg:items-start">
              <HeroLeaseMark className="mb-4 h-[126px] w-[164px] lg:hidden" />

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
              <p className="m-0 mt-3">
                <a
                  href="/results/demo"
                  className={
                    isNavyHero
                      ? "inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] font-semibold text-[var(--on-dark)] underline underline-offset-4"
                      : "inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink)] underline underline-offset-4"
                  }
                >
                  {t("home_sample_link")}
                </a>
              </p>
            </div>

            <div className="hidden justify-center lg:flex">
              <HeroLeaseMark className="h-auto w-full max-w-[380px]" />
            </div>
          </div>
        </section>

        {/* ═══════════════ SCREEN 2: HOW IT WORKS (3 BOLD BRAND-COLOURED CARDS, 96PX ICONS, BIG NUMBERS) ═══════════════ */}
        <section
          aria-labelledby="how-heading"
          data-surface="dark"
          className={
            isNavyHero
              ? "flex min-h-[calc(100svh-var(--nav-height))] items-center border-b-2 border-[var(--ink)] bg-[var(--forest)] py-14 sm:py-20 text-[var(--on-dark)]"
              : "flex min-h-[calc(100svh-var(--nav-height))] items-center border-b-2 border-[var(--ink)] bg-[var(--navy)] py-14 sm:py-20 text-[var(--on-dark)]"
          }
        >
          <div className="ctl-container">
            <h2
              id="how-heading"
              className="ctl-display m-0 mb-10 text-center text-[var(--on-dark)]"
            >
              {t("home_how_heading")}
            </h2>

            <ol className="m-0 grid list-none grid-cols-1 gap-6 p-0 md:grid-cols-3 md:gap-8">
              {[
                {
                  n: "1",
                  title: t("home_step1_title"),
                  Icon: IconMapPin,
                  cardBg: "bg-[var(--sun)] text-[var(--ink)]",
                  numColor: "text-[var(--ink)]",
                  iconBg: "bg-[var(--paper)]",
                  titleColor: "text-[var(--ink)]",
                  surface: "light" as const,
                },
                {
                  n: "2",
                  title: t("home_step2_title"),
                  Icon: IconUpload,
                  cardBg: "bg-[var(--forest)] text-[var(--on-dark)]",
                  numColor: "text-[var(--sun)]",
                  iconBg: "bg-[var(--sun)]",
                  titleColor: "text-[var(--on-dark)]",
                  surface: "dark" as const,
                },
                {
                  n: "3",
                  title: t("home_step3_title"),
                  Icon: IconWarning,
                  cardBg: "bg-[var(--burgundy)] text-[var(--on-dark)]",
                  numColor: "text-[var(--sun)]",
                  iconBg: "bg-[var(--paper)]",
                  titleColor: "text-[var(--on-dark)]",
                  surface: "dark" as const,
                },
              ].map(({ n, title, Icon, cardBg, numColor, iconBg, titleColor, surface }) => (
                <li
                  key={n}
                  data-surface={surface}
                  className={`flex flex-col items-center justify-between rounded-[var(--radius-md)] border-2 border-[var(--ink)] p-8 sm:p-10 text-center ${cardBg}`}
                >
                  <div className="flex w-full items-start justify-between">
                    <span
                      className={`font-display text-[length:var(--text-display)] font-medium leading-none tracking-[-0.04em] tabular-nums ${numColor}`}
                    >
                      {n}
                    </span>
                  </div>
                  <div
                    className={`my-6 flex h-32 w-32 items-center justify-center rounded-[var(--radius-md)] border-2 border-[var(--ink)] ${iconBg}`}
                  >
                    <Icon size={96} aria-hidden={true} />
                  </div>
                  <h3 className={`ctl-h2 m-0 ${titleColor}`}>{title}</h3>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ═══════════════ SCREEN 3: THE MAP (FULL-BLEED PHONE MAP, STICKY-NAV CLEARANCE) ═══════════════ */}
        <section
          id="state-coverage"
          aria-labelledby="map-heading"
          className="scroll-mt-[var(--nav-height)] flex min-h-[calc(100svh-var(--nav-height))] flex-col justify-center bg-[var(--paper)] py-10 sm:py-16"
        >
          <div className="ctl-container mb-5 text-center sm:mb-8">
            <h2 id="map-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
              {t("home_map_heading")}
            </h2>
            <p className="ctl-lead m-0 text-[var(--ink-2)]">{t("home_map_sub")}</p>
          </div>

          <div className="mx-auto w-full max-w-5xl sm:px-6 lg:px-8">
            <USStateMap onStateClick={handleStateTap} fullBleedMobile />
          </div>

          <div className="ctl-container mt-8 flex flex-col items-center gap-3 text-center">
            <Button href="/check" variant="primary" size="lg">
              {t("home_cta")}
            </Button>
            <a
              href="/states"
              className="inline-flex min-h-[44px] items-center font-sans text-[length:var(--text-small)] font-semibold text-[var(--action)] underline underline-offset-4"
            >
              {t("state_back_all")}
            </a>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
