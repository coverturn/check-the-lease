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
      <div className="ctl-label mb-1.5 text-[var(--action)]">Section {n}</div>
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
          <span aria-hidden="true" className="font-mono font-bold text-[var(--action)]">
            →
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Privacy() {
  const { lang } = useLanguage();
  usePageMeta(
    lang === "es" ? "Política de privacidad · Check the Lease" : "Privacy Policy · Check the Lease",
    "Check the Lease privacy policy: how your lease document and session data are handled.",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <SkipLink />
      <Nav />

      <main id="main" className="ctl-container flex-1 py-12 sm:py-16" role="main">
        <article className="ctl-reading flex flex-col gap-8">
          <header className="border-b border-[var(--border-quiet)] pb-8">
            <div className="ctl-label mb-2 text-[var(--action)]">Privacy Policy</div>
            <h1 className="ctl-display m-0 mb-4 text-[var(--ink)]">
              We built privacy in <em className="italic text-[var(--navy)]">from the start.</em>
            </h1>
            <p className="ctl-lead m-0 mb-4 text-[var(--ink-2)]">
              Your lease document is personal. We treat it that way. That's why we designed a system that processes everything in memory and stores nothing.
            </p>
            <div className="ctl-label text-[var(--ink-2)]">Last updated: {LAST_UPDATED}</div>
          </header>

          <div
            role="note"
            className="rounded-[var(--radius-md)] border-2 border-[var(--burgundy)] bg-[var(--tint-burgundy)] p-5"
          >
            <div className="ctl-label mb-1 text-[var(--burgundy)]">
              {lang === "es" ? "Aviso de política versión 1" : "Version 1 policy notice"}
            </div>
            <p className="ctl-small m-0 text-[var(--ink)]">
              {lang === "es"
                ? "Esta política se actualizó en mayo de 2026 y describe la versión 1 de Check the Lease. Todavía no se ha actualizado para la versión 2. El texto legal oficial se muestra en inglés."
                : "This policy was last updated in May 2026 and describes version 1 of Check the Lease. It has not yet been updated for version 2 and should not be read as the final version 2 privacy policy."}
            </p>
          </div>

          <PolicySection n="01" title="What we collect">
            <p className="m-0">
              Check the Lease is designed to collect as little as possible. When you use this service, the only data we receive is:
            </p>
            <Ul
              items={[
                "The text content extracted from your lease PDF (sent to our analysis endpoint for AI processing, then discarded).",
                "The intake form data you provide: your state, your role (renter or landlord), your stage (pre- or post-signing), and the optional context flags you select (parent, housing aid, student, reviewing for someone else).",
                "Standard server request logs (IP address, timestamp, HTTP method) that are retained for up to 30 days for security and error monitoring only.",
              ]}
            />
            <p className="m-0">
              We do not collect your name, email address, physical address, financial information, or any other personally identifiable information.
            </p>
          </PolicySection>

          <PolicySection n="02" title="Your lease document">
            <p className="m-0">Your PDF lease document is handled as follows:</p>
            <Ul
              items={[
                "It is parsed in your browser using JavaScript's File API. The raw bytes never leave your device in their original form.",
                "The extracted text content is sent over HTTPS to our server for AI analysis.",
                "The server passes this text to an AI provider (Anthropic's Claude) for analysis. This transmission is governed by Anthropic's data processing agreements.",
                "Neither our server nor the AI provider retains your lease text after the analysis request completes.",
                "The analysis results are returned to your browser and stored in session storage only. This is a browser-level, temporary, per-tab store that is deleted when you close or refresh the tab.",
              ]}
            />
          </PolicySection>

          <PolicySection n="03" title="Cookies and tracking">
            <p className="m-0">
              We do not use advertising cookies, analytics pixels, or third-party tracking scripts. We do not track your behavior across sessions, sites, or devices.
            </p>
            <p className="m-0">
              If your browser issues a session cookie for technical reasons (such as CSRF protection), it is a first-party, functional cookie only. It contains no personal information and expires at the end of your session.
            </p>
          </PolicySection>

          <PolicySection n="04" title="Third-party services">
            <p className="m-0">Check the Lease uses the following third-party services:</p>
            <Ul
              items={[
                "Anthropic (Claude API) for AI analysis of lease text. Anthropic's privacy policy governs their handling of API requests. We have configured our usage to disable training on API inputs where this option is available.",
                "Replit for infrastructure and hosting. Replit's privacy policy governs their handling of server infrastructure.",
              ]}
            />
            <p className="m-0">We do not sell, rent, or share your data with any other third party.</p>
          </PolicySection>

          <PolicySection n="05" title="Data retention">
            <p className="m-0">We retain essentially nothing about individual users. Specifically:</p>
            <Ul
              items={[
                "Lease text: not retained after analysis request completion.",
                "Analysis results: stored in your browser's session storage only, not on our servers.",
                "Server request logs (IP, timestamp, response code): retained for up to 30 days for security monitoring, then deleted.",
                "We have no user accounts, so there is no user profile data to retain or delete.",
              ]}
            />
          </PolicySection>

          <PolicySection n="06" title="Your rights">
            <p className="m-0">
              Because we store no personal data about you, most data subject rights (access, correction, deletion, portability) are satisfied by default. There is nothing we hold about you to provide, correct, or delete.
            </p>
            <p className="m-0">
              If you have a question about data that may have been captured in server request logs, or any other privacy concern, contact us at the address below.
            </p>
          </PolicySection>

          <PolicySection n="07" title="Children">
            <p className="m-0">
              Check the Lease is not directed to children under 13. We do not knowingly collect personal information from anyone under 13. If you believe a child has provided personal information to us, please contact us.
            </p>
          </PolicySection>

          <PolicySection n="08" title="Changes to this policy">
            <p className="m-0">
              We may update this Privacy Policy from time to time. When we do, we will update the "Last updated" date at the top of this page. We encourage you to review this policy periodically. Continued use of Check the Lease after any changes constitutes your acceptance of the updated policy.
            </p>
          </PolicySection>

          <PolicySection n="09" title="Contact">
            <p className="m-0">
              If you have questions, concerns, or requests related to this Privacy Policy or our data practices, please reach out. Because we built this for the Replit Buildathon, contact is through the Replit platform for the time being.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button href="/about" variant="secondary">
                About this project
              </Button>
              <Button href="/terms" variant="link">
                Terms of Service →
              </Button>
            </div>
          </PolicySection>
        </article>
      </main>

      <Footer />
    </div>
  );
}
