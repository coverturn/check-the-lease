import { useEffect } from "react";
import { useLocation } from "wouter";
import { SkipLink } from "@/components/SkipLink";
import { USStateMap } from "@/components/USStateMap";
import { Button } from "@/components/ds/Button";
import { FlagCard } from "@/components/ds/FlagCard";
import { Footer } from "@/components/ds/Footer";
import { Nav } from "@/components/ds/Nav";
import { useLanguage } from "@/contexts/LanguageContext";
import { useT } from "@/lib/translations";
import { usePageMeta } from "@/lib/page-meta";
import { track } from "@/lib/analytics";
import { FEATURE_FLAGS } from "@/lib/feature-flags";

function TopicIcon({ kind }: { kind: "deposit" | "entry" | "repairs" | "fees" | "ending" | "eviction" }) {
  const common = {
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (kind) {
    case "deposit":
      return (
        <svg {...common}>
          <rect x="3" y="6" width="18" height="12" rx="2" />
          <circle cx="12" cy="12" r="2.5" />
        </svg>
      );
    case "entry":
      return (
        <svg {...common}>
          <path d="M5 20V4h10v16" />
          <path d="M3 20h18" />
          <circle cx="12" cy="12" r="1" />
        </svg>
      );
    case "repairs":
      return (
        <svg {...common}>
          <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-5.6 5.6a1.5 1.5 0 0 0 2.1 2.1l5.6-5.6a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.1-2.1 2.3-2.3Z" />
        </svg>
      );
    case "fees":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case "ending":
      return (
        <svg {...common}>
          <rect x="4" y="5" width="16" height="15" rx="2" />
          <path d="M8 3v4M16 3v4M4 10h16" />
        </svg>
      );
    case "eviction":
      return (
        <svg {...common}>
          <path d="M6 3h9l4 4v14H6V3Z" />
          <path d="M15 3v4h4M9 12h6M9 16h4" />
        </svg>
      );
  }
}

export default function Home() {
  const [, navigate] = useLocation();
  const { lang } = useLanguage();
  const t = useT(lang);
  const isEs = lang === "es";

  usePageMeta(t("meta_home_title"), t("meta_home_desc"), {
    path: "/",
    lang,
    pageType: "home",
    includeWebSite: true,
    includeOrganization: true,
  });

  useEffect(() => {
    track("landed", { page: "/", language: lang });
  }, [lang]);

  const handleStateTap = (code: string) => {
    navigate(`/states/${code.toLowerCase()}`);
  };

  const heroHeadline = isEs
    ? "Tu contrato pide $9,600 de depósito. El límite normal es un mes de renta."
    : "Your lease asks for a $9,600 deposit. The usual limit is one month's rent.";
  const heroLawLine = isEs
    ? "En California, la mayoría de los depósitos tienen un tope de un mes de renta."
    : "California limits most security deposits to one month's rent.";

  const lockHeadline = isEs
    ? "Tu contrato dice que el dueño puede cambiar las cerraduras si te atrasas. La regla de California pide ir a la corte primero."
    : "Your lease says the landlord can change the locks if rent is late. California rules require a court order first.";
  const lockLawLine = isEs
    ? "Las reglas de California piden una orden de la corte antes de sacar a un inquilino. Esta parte se salta ese paso."
    : "California rules call for a court order before a renter is removed. This line skips that step.";
  const lockAction = isEs
    ? "Pregunta: \"¿Puede quitar la parte sobre cambiar las cerraduras?\""
    : "Ask: \"Can we remove the line about changing locks?\"";

  const topics = [
    { key: "deposit" as const, label: t("home_topic_deposit") },
    { key: "entry" as const, label: t("home_topic_entry") },
    { key: "repairs" as const, label: t("home_topic_repairs") },
    { key: "fees" as const, label: t("home_topic_late_fees") },
    { key: "ending" as const, label: t("home_topic_ending") },
    { key: "eviction" as const, label: t("home_topic_eviction") },
  ];

  const faqs = [
    { q: t("home_faq_1_q"), a: t("home_faq_1_a") },
    { q: t("home_faq_2_q"), a: t("home_faq_2_a") },
    { q: t("home_faq_3_q"), a: t("home_faq_3_a") },
    { q: t("home_faq_4_q"), a: t("home_faq_4_a") },
    { q: t("home_faq_5_q"), a: t("home_faq_5_a") },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* (1) HERO: Real product example built from FlagCard with 6s CSS-only loop */}
        <section
          aria-labelledby="hero-heading"
          data-surface="light"
          className="border-b-2 border-[var(--ink)] bg-[var(--sun)] py-10 text-[var(--ink)] sm:py-16"
        >
          <div className="ctl-container grid grid-cols-1 items-center gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-12">
            <div className="flex flex-col items-start">
              <h1 id="hero-heading" className="ctl-display m-0 text-[var(--ink)]">
                {t("home_h1_line1")}
              </h1>

              <p className="ctl-lead m-0 mt-4 max-w-md text-[var(--ink)]">
                {t("home_lead")}
              </p>

              <div className="mt-7">
                <Button
                  href="/check"
                  variant="primary"
                  size="lg"
                  className="px-9 py-4 text-[length:var(--text-lead)]"
                >
                  {t("home_cta")}
                </Button>
              </div>

              <p className="ctl-small m-0 mt-4 font-medium text-[var(--ink)]">
                {t("home_quiet")}
              </p>
            </div>

            {/* Product-in-action preview (6s CSS loop, static final frame on reduced motion) */}
            <div
              data-testid="home-hero-example"
              aria-label={t("home_example_label")}
              className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper)] p-5 text-[var(--ink)] sm:p-6"
            >
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-quiet)] pb-2.5">
                <span className="font-sans text-[length:var(--text-small)] font-semibold text-[var(--ink-2)]">
                  {t("home_example_label")}
                </span>
                <span className="font-mono text-[length:var(--text-label)] text-[var(--ink-2)]">
                  {isEs ? "Sección 3" : "Section 3"}
                </span>
              </div>

              <p lang="en" className="m-0 font-serif text-[length:var(--text-body)] italic text-[var(--ink)]">
                “Tenant pays{" "}
                <mark className="ctl-hero-demo-highlight px-1 py-0.5 text-[var(--ink)]">
                  $9,600 (three months&apos; rent)
                </mark>{" "}
                as a deposit.”
              </p>

              <div className="ctl-hero-demo-finding -mx-2 mt-4 border-t border-[var(--border-quiet)] px-2 pt-4 pb-1">
                <FlagCard
                  severity="high"
                  headingLevel="h2"
                  title={heroHeadline}
                  quote="Tenant pays $9,600 (three months' rent) as a deposit."
                  quoteLang={isEs ? "en" : undefined}
                  matchedPhrase="$9,600 (three months' rent)"
                  location={isEs ? "Sección 3" : "Section 3"}
                  explanation={heroLawLine}
                  citation="Cal. Civ. Code § 1950.5"
                  stateCode="CA"
                  className="border-t-0 bg-transparent py-0"
                />
              </div>
            </div>
          </div>
        </section>

        {/* (2) WHAT YOU GET: Distinct lock-change sample finding at reading size + clear sample CTA + flagged-off video slot */}
        <section
          aria-labelledby="what-you-get-heading"
          className="border-b border-[var(--border-quiet)] bg-[var(--paper)] py-12 sm:py-16"
        >
          <div className="ctl-container max-w-3xl">
            <h2 id="what-you-get-heading" className="ctl-h2 m-0 mb-6 text-[var(--ink)]">
              {t("home_what_you_get_heading")}
            </h2>

            <div data-testid="home-sample-finding">
              <FlagCard
                severity="high"
                exampleLabel={t("home_example_label")}
                title={lockHeadline}
                quote="If rent is 5 days late, Landlord may change the locks without going to court."
                quoteLang={isEs ? "en" : undefined}
                matchedPhrase="change the locks without going to court"
                location={isEs ? "Sección 5" : "Section 5"}
                explanation={lockLawLine}
                citation="Cal. Civ. Code § 789.3"
                whatYouCanDo={lockAction}
                stateCode="CA"
                showLegalHelpLink={true}
              />
            </div>

            <div className="mt-6">
              <Button href="/results/demo" variant="secondary" size="lg">
                {t("home_sample_link")}
              </Button>
            </div>

            {/* Flagged-off slot for a future walkthrough video (renders nothing when OFF) */}
            {FEATURE_FLAGS.homeSampleVideo ? (
              <div data-testid="home-sample-video-slot" className="mt-8" />
            ) : null}
          </div>
        </section>

        {/* (3) WHAT WE CHECK: Six plain topics with icons */}
        <section
          aria-labelledby="what-we-check-heading"
          className="border-b border-[var(--border-quiet)] bg-[var(--paper-2)] py-12 sm:py-16"
        >
          <div className="ctl-container max-w-4xl">
            <h2 id="what-we-check-heading" className="ctl-h2 m-0 mb-6 text-[var(--ink)]">
              {t("home_what_we_check_heading")}
            </h2>

            <ul className="m-0 grid list-none grid-cols-2 gap-4 p-0 sm:grid-cols-3">
              {topics.map((topic) => (
                <li
                  key={topic.key}
                  className="flex items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--border-quiet)] bg-[var(--paper)] px-4 py-4 font-sans text-[length:var(--text-body)] font-semibold text-[var(--ink)]"
                >
                  <span className="shrink-0 text-[var(--ink)]">
                    <TopicIcon kind={topic.key} />
                  </span>
                  <span>{topic.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* (4) WHO IT IS FOR: Two cards (Renting / Landlord) + "Before you sign or after." */}
        <section
          aria-labelledby="who-heading"
          className="border-b border-[var(--border-quiet)] bg-[var(--paper)] py-12 sm:py-16"
        >
          <div className="ctl-container max-w-4xl">
            <h2 id="who-heading" className="ctl-h2 m-0 text-[var(--ink)]">
              {t("home_who_heading")}
            </h2>
            <p className="ctl-lead m-0 mt-2 mb-6 text-[var(--ink-2)]">
              {t("home_who_line")}
            </p>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper-2)] p-6">
                <h3 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{t("home_who_renter_title")}</h3>
                <p className="ctl-body m-0 text-[var(--ink-2)]">{t("home_who_renter_body")}</p>
              </div>
              <div className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper-2)] p-6">
                <h3 className="ctl-h3 m-0 mb-2 text-[var(--ink)]">{t("home_who_landlord_title")}</h3>
                <p className="ctl-body m-0 text-[var(--ink-2)]">{t("home_who_landlord_body")}</p>
              </div>
            </div>
          </div>
        </section>

        {/* (5) WHY TRUST IT: Three short factual statements */}
        <section
          aria-labelledby="trust-heading"
          data-surface="dark"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-12 text-[var(--on-dark)] sm:py-16"
        >
          <div className="ctl-container max-w-4xl">
            <h2 id="trust-heading" className="ctl-h2 m-0 mb-6 text-[var(--on-dark)]">
              {t("home_trust_heading")}
            </h2>
            <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-3 sm:gap-6">
              {[t("home_trust_1"), t("home_trust_2"), t("home_trust_3")].map((fact) => (
                <li
                  key={fact}
                  className="border-l-4 border-[var(--sun)] pl-4 font-display text-[length:var(--text-h3)] text-[var(--on-dark)]"
                >
                  {fact}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* (6) HOW IT WORKS: Three steps in ONE compact row */}
        <section
          aria-labelledby="how-heading"
          className="border-b border-[var(--border-quiet)] bg-[var(--paper)] py-12 sm:py-14"
        >
          <div className="ctl-container max-w-4xl">
            <h2 id="how-heading" className="ctl-h2 m-0 mb-6 text-[var(--ink)]">
              {t("home_how_heading")}
            </h2>
            <ol className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-3 sm:gap-6">
              {[
                { n: "1", title: t("home_step1_title") },
                { n: "2", title: t("home_step2_title") },
                { n: "3", title: t("home_step3_title") },
              ].map((step) => (
                <li
                  key={step.n}
                  className="flex items-baseline gap-3 border-t-2 border-[var(--ink)] pt-3"
                >
                  <span className="font-mono text-[length:var(--text-h3)] font-bold text-[var(--ink-2)]">
                    {step.n}
                  </span>
                  <span className="ctl-h3 text-[var(--ink)]">{step.title}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* (7) FIND YOUR STATE: Compact map (~half height), below everything above */}
        <section
          id="state-coverage"
          aria-labelledby="map-heading"
          className="border-b border-[var(--border-quiet)] bg-[var(--paper-2)] py-12 sm:py-14"
        >
          <div className="ctl-container max-w-4xl">
            <h2 id="map-heading" className="ctl-h2 m-0 mb-2 text-[var(--ink)]">
              {t("home_map_heading")}
            </h2>
            <p className="ctl-small m-0 mb-5 text-[var(--ink-2)]">{t("home_map_sub")}</p>
            <USStateMap onStateClick={handleStateTap} compact />
          </div>
        </section>

        {/* (8) FIVE QUESTIONS AND ANSWERS */}
        <section
          id="after-map"
          aria-labelledby="faq-heading"
          className="border-b border-[var(--border-quiet)] bg-[var(--paper)] py-12 sm:py-16"
        >
          <div className="ctl-container max-w-3xl">
            <h2 id="faq-heading" className="ctl-h2 m-0 mb-6 text-[var(--ink)]">
              {t("home_faq_heading")}
            </h2>
            <dl className="m-0 divide-y divide-[var(--border-quiet)] border-y border-[var(--border-quiet)]">
              {faqs.map((item) => (
                <div key={item.q} className="py-5">
                  <dt className="ctl-h3 m-0 text-[var(--ink)]">{item.q}</dt>
                  <dd className="ctl-body m-0 mt-2 text-[var(--ink-2)]">{item.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* (9) ONE CLOSING BUTTON */}
        <section
          aria-labelledby="closing-heading"
          className="bg-[var(--paper-2)] py-12 text-center sm:py-16"
        >
          <div className="ctl-container max-w-xl">
            <h2 id="closing-heading" className="ctl-h2 m-0 mb-6 text-[var(--ink)]">
              {t("home_closing_heading")}
            </h2>
            <Button
              href="/check"
              variant="primary"
              size="lg"
              className="px-9 py-4 text-[length:var(--text-lead)]"
            >
              {t("home_cta")}
            </Button>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
