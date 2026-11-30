import React from "react";
import { SkipLink } from "@/components/SkipLink";
import { Button, Footer, Nav } from "@/components/ds";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageMeta } from "@/lib/page-meta";

const LAST_UPDATED = "May 2026";

function PolicySection({
  n,
  title,
  children,
}: {
  n: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b border-[var(--border-quiet)] pb-8 last:border-b-0">
      <div className="ctl-label mb-1.5 text-[var(--navy)]">Section {n}</div>
      <h2 className="ctl-h3 m-0 mb-4 text-[var(--ink)]">{title}</h2>
      <div className="ctl-body flex flex-col gap-4 text-[var(--ink)]">{children}</div>
    </section>
  );
}

function Ul({ items }: { items: string[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2.5 text-[var(--ink)]">
          <span aria-hidden="true" className="font-mono font-bold text-[var(--navy)]">
            →
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Terms() {
  const { lang } = useLanguage();
  usePageMeta(
    lang === "es" ? "Términos de uso · Check the Lease" : "Terms of Service · Check the Lease",
    "Terms of Service for Check the Lease: legal information only, not legal advice.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="ctl-container flex-1 py-12 sm:py-16" role="main">
        <article className="ctl-reading flex flex-col gap-8">
          <header className="border-b border-[var(--border-quiet)] pb-8">
            <div className="ctl-label mb-2 text-[var(--burgundy)]">Terms of Service</div>
            <h1 className="ctl-display m-0 mb-4 text-[var(--ink)]">
              A few ground rules. <em className="italic text-[var(--navy)]">Plain English, naturally.</em>
            </h1>
            <p className="ctl-lead m-0 mb-4 text-[var(--ink-2)]">
              By using Check the Lease, you agree to these terms. They're written to be readable, not evasive.
            </p>
            <div className="ctl-label text-[var(--ink-2)]">Last updated: {LAST_UPDATED}</div>
          </header>

          {lang === "es" && (
            <div
              role="note"
              className="rounded-[var(--radius-md)] border-2 border-[var(--ink)] bg-[var(--paper-2)] p-4"
            >
              <p className="ctl-small m-0 text-[var(--ink)]">
                El texto legal oficial de los términos de uso se muestra en inglés.
              </p>
            </div>
          )}

          <div
            role="note"
            className="rounded-[var(--radius-md)] border-2 border-[var(--burgundy)] bg-[var(--tint-burgundy)] p-5"
          >
            <h2 className="ctl-h3 m-0 mb-2 text-[var(--burgundy)]">
              This service provides legal information, not legal advice.
            </h2>
            <p className="ctl-body m-0 text-[var(--ink)]">
              Check the Lease is not a law firm. We do not provide legal advice. No attorney-client relationship is formed by using this service. The analysis we provide is educational and informational only. For advice specific to your legal situation, consult a qualified attorney.
            </p>
          </div>

          <PolicySection n="01" title="What this service is">
            <p className="m-0">
              Check the Lease is an AI-powered tool that reads residential lease agreements in PDF format and produces a plain-English analysis. This analysis includes extracted key terms, clauses that may conflict with applicable state law, commonly missing lease protections, and suggested questions to raise with the other party.
            </p>
            <p className="m-0">
              The service is provided free of charge and without requiring registration or account creation.
            </p>
          </PolicySection>

          <PolicySection n="02" title="What this service is not">
            <p className="m-0">By using Check the Lease, you acknowledge and agree that:</p>
            <Ul
              items={[
                "Check the Lease provides legal information, not legal advice. These are different things.",
                "We are not a law firm and do not employ attorneys in connection with this service.",
                "No attorney-client relationship is created by your use of this service.",
                "The analysis we provide may be incomplete, inaccurate, or outdated. State law changes, and AI models have knowledge cutoffs.",
                "We make no warranty, express or implied, that our analysis is correct, complete, or fit for any particular purpose.",
                "Nothing in our analysis should be construed as a recommendation to sign, not sign, terminate, enforce, or take any action with respect to a lease agreement.",
              ]}
            />
          </PolicySection>

          <PolicySection n="03" title="Your use of the service">
            <p className="m-0">
              You agree to use Check the Lease only for lawful purposes and in accordance with these Terms. Specifically, you agree not to:
            </p>
            <Ul
              items={[
                "Upload documents that you do not have the right to upload or analyze.",
                "Use the service to engage in any form of harassment, fraud, or deceptive practice.",
                "Attempt to reverse-engineer, scrape, or systematically extract data from the service.",
                "Use the service in any way that could harm, disrupt, or impair its availability for other users.",
                "Represent our analysis as legal advice, or use it to mislead any other party.",
              ]}
            />
            <p className="m-0">
              You are solely responsible for your decisions and actions taken in connection with any lease agreement. We are not liable for any consequence of those decisions.
            </p>
          </PolicySection>

          <PolicySection n="04" title="Intellectual property">
            <p className="m-0">
              The Check the Lease service, including its design, code, content, and methodology, is the intellectual property of its creator. All rights reserved.
            </p>
            <p className="m-0">
              Your lease document remains your property (or the property of its original author). We assert no intellectual property rights over it.
            </p>
            <p className="m-0">
              The analysis we generate in response to your submission is provided to you for your personal, non-commercial use. You may not resell, republish, or represent our analysis as your own work without attribution.
            </p>
          </PolicySection>

          <PolicySection n="05" title="Disclaimers and limitation of liability">
            <p className="m-0">
              The service is provided "as is" and "as available" without warranty of any kind, express or implied. We do not warrant that:
            </p>
            <Ul
              items={[
                "The service will be uninterrupted or error-free.",
                "The analysis produced is accurate, complete, or current.",
                "The service will meet your specific requirements.",
                "Any errors in the service will be corrected.",
              ]}
            />
            <p className="m-0">
              To the fullest extent permitted by law, Check the Lease and its creators shall not be liable for any indirect, incidental, special, consequential, or punitive damages, including but not limited to loss of money, opportunity, or legal rights, arising out of your use of this service, even if we have been advised of the possibility of such damages.
            </p>
            <p className="m-0">
              Our total liability to you for any claims arising out of or relating to these Terms or the service shall not exceed the amount you paid to access the service (which, as the service is free, is zero).
            </p>
          </PolicySection>

          <PolicySection n="06" title="Third-party services">
            <p className="m-0">
              Check the Lease uses Anthropic's Claude API to perform lease analysis. By using this service, your lease text is transmitted to Anthropic's infrastructure. Anthropic's own terms of service and privacy policy apply to that transmission. We are not responsible for Anthropic's data handling practices.
            </p>
            <p className="m-0">
              We select third-party providers with data protection in mind and configure our usage to limit data retention where possible.
            </p>
          </PolicySection>

          <PolicySection n="07" title="Availability and changes">
            <p className="m-0">
              We reserve the right to modify, suspend, or discontinue the service at any time, with or without notice. We may also update these Terms at any time. The "Last updated" date at the top of this page indicates when the most recent changes were made.
            </p>
            <p className="m-0">
              Continued use of the service after any modification to these Terms constitutes acceptance of the updated Terms.
            </p>
          </PolicySection>

          <PolicySection n="08" title="Governing law">
            <p className="m-0">
              These Terms are governed by and construed in accordance with the laws of the United States and the state in which the service is operated. Any disputes arising under these Terms shall be subject to the exclusive jurisdiction of the applicable courts.
            </p>
          </PolicySection>

          <PolicySection n="09" title="Questions about these terms">
            <p className="m-0">
              If you have questions about these Terms, please reach out through the Replit platform. These terms were prepared for the Replit 10 Year Buildathon and will be revised as the service evolves.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button href="/privacy" variant="secondary">
                Privacy Policy
              </Button>
              <Button href="/about" variant="link">
                About →
              </Button>
            </div>
          </PolicySection>
        </article>
      </main>

      <Footer />
    </div>
  );
}
