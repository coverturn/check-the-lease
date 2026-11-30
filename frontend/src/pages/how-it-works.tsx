import { SkipLink } from "@/components/SkipLink";
import { IconHouseSmall, IconUser } from "@/components/icons/Icon";
import { Button, ColorBlock, Footer, Nav, Notice } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const EIGHT_STEPS = [
  {
    n: "01",
    bg: "bg-[var(--paper)] text-[var(--ink)]",
    dark: false,
    title: "Read your file",
    body: "We pull out the text in memory. We do not save your file.",
  },
  {
    n: "02",
    bg: "bg-[var(--navy)] text-[var(--on-dark)]",
    dark: true,
    title: "Check the state",
    body: "We make sure it is a lease and check which state it names.",
  },
  {
    n: "03",
    bg: "bg-[var(--paper-2)] text-[var(--ink)]",
    dark: false,
    title: "Find key parts",
    body: "We pull out rent, deposit, fees, entry rules, and exact quotes.",
  },
  {
    n: "04",
    bg: "bg-[var(--forest)] text-[var(--on-dark)]",
    dark: true,
    title: "Match state rules",
    body: "We check each part against the rules on file for your state.",
  },
  {
    n: "05",
    bg: "bg-[var(--sun)] text-[var(--ink)]",
    dark: false,
    title: "Double-check in code",
    body: "Code checks every quote and rule. Anything we cannot verify gets dropped.",
  },
  {
    n: "06",
    bg: "bg-[var(--navy)] text-[var(--on-dark)]",
    dark: true,
    title: "Rank the risk",
    body: "Each item gets a clear tag: high, medium, or low.",
  },
  {
    n: "07",
    bg: "bg-[var(--burgundy)] text-[var(--on-dark)]",
    dark: true,
    title: "Flag big issues for help",
    body: "Big risks get a clear note to talk to a lawyer or free legal aid.",
  },
  {
    n: "08",
    bg: "bg-[var(--paper)] text-[var(--ink)]",
    dark: false,
    title: "Write your report",
    body: "You get plain words first, with the quote and law one tap away.",
  },
] as const;

export default function HowItWorks() {
  const { lang } = useLanguage();

  usePageMeta(
    lang === "es" ? "Cómo funciona · Check the Lease" : "How it works · Check the Lease",
    "See the 8 simple steps Check the Lease uses to read your lease and show what looks risky.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="flex-1" role="main">
        {/* Bold full-bleed header */}
        <section
          data-surface="dark"
          aria-labelledby="hiw-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--navy)] py-14 text-[var(--on-dark)] sm:py-20"
        >
          <div className="ctl-container text-center">
            <h1 id="hiw-heading" className="ctl-display m-0 mb-4 text-[var(--on-dark)]">
              How it <em className="italic text-[var(--sun)]">works.</em>
            </h1>
            <p className="ctl-lead mx-auto m-0 mb-8 max-w-lg text-[var(--on-dark-2)]">
              Eight clear steps from your file to a plain report.
            </p>
            <Button
              href="/check"
              variant="onDark"
              size="lg"
              className="bg-[var(--sun)] text-[var(--ink)] hover:bg-[var(--paper)]"
            >
              Check my lease
            </Button>
          </div>
        </section>

        {/* Eight steps, one step per full-bleed band */}
        {EIGHT_STEPS.map((step) => (
          <section
            key={step.n}
            data-surface={step.dark ? "dark" : "light"}
            aria-labelledby={`step-${step.n}`}
            className={`border-b-2 border-[var(--ink)] py-14 sm:py-20 ${step.bg}`}
          >
            <div className="ctl-container max-w-2xl text-center">
              <div
                className={
                  step.dark
                    ? "ctl-label mb-3 text-[var(--sun)]"
                    : "ctl-label mb-3 text-[var(--ink)]"
                }
              >
                Step {step.n} of 08
              </div>
              <h2 id={`step-${step.n}`} className="ctl-h2 m-0 mb-3">
                {step.title}
              </h2>
              <p
                className={
                  step.dark
                    ? "ctl-lead mx-auto m-0 max-w-lg text-[var(--on-dark-2)]"
                    : "ctl-lead mx-auto m-0 max-w-lg text-[var(--ink)]"
                }
              >
                {step.body}
              </p>
            </div>
          </section>
        ))}

        {/* Short Renters and Landlords section moved from Home */}
        <section
          aria-labelledby="who-heading"
          className="border-b-2 border-[var(--ink)] bg-[var(--paper-2)] py-14 sm:py-20"
        >
          <div className="ctl-container">
            <h2 id="who-heading" className="ctl-h2 m-0 mb-8 text-center text-[var(--ink)]">
              Made for both sides.
            </h2>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <ColorBlock tone="navy" shadow="ink" padding="lg">
                <div className="mb-3">
                  <IconUser size={40} aria-hidden={true} />
                </div>
                <h3 className="ctl-h3 m-0 mb-2 text-[var(--on-dark)]">For renters</h3>
                <p className="ctl-body m-0 mb-5 text-[var(--on-dark-2)]">
                  Spot risky lines and see what to ask before you sign.
                </p>
                <Button href="/check" variant="onDark">
                  Check a lease
                </Button>
              </ColorBlock>

              <ColorBlock tone="forest" shadow="ink" padding="lg">
                <div className="mb-3">
                  <IconHouseSmall size={40} aria-hidden={true} />
                </div>
                <h3 className="ctl-h3 m-0 mb-2 text-[var(--on-dark)]">For landlords</h3>
                <p className="ctl-body m-0 mb-5 text-[var(--on-dark-2)]">
                  Catch old lines and missing rules before you send a lease.
                </p>
                <Button href="/check" variant="onDark">
                  Check a template
                </Button>
              </ColorBlock>
            </div>

            <div className="mt-10">
              <Notice />
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
