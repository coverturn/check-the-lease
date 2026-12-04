import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import axe from "axe-core";
import fs from "node:fs";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { FEATURE_FLAGS } from "@/lib/feature-flags";
import HomePage from "@/pages/home";
import CheckPage from "@/pages/check";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

function renderWithLang(lang: "en" | "es", ui: React.ReactElement) {
  window.localStorage.setItem("ctl-lang", lang);
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe("Part 5: rebuilt Home page (EN & ES, 9 sections, CSS loop, reduced motion, axe = 0)", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.history.pushState({}, "", "/");
  });

  it("renders all 9 sections in exact order in English and Spanish with zero axe violations and flagged-off video slot", async () => {
    expect(FEATURE_FLAGS.homeSampleVideo).toBe(false);

    for (const [lang, expected] of [
      [
        "en",
        {
          h1: "Check your lease.",
          lead: "Upload it. See which lines may break your state's rules, in plain words.",
          quiet: "Free. No account. File not kept.",
          example: "Example",
          whatYouGet: "What you get",
          sampleCta: "See the full sample report",
          whatWeCheck: "What we check",
          topics: ["Deposit", "Entry", "Repairs", "Late fees", "Ending the lease", "Eviction notice"],
          who: "Who it is for",
          whoLine: "Before you sign or after.",
          trust: "Why trust it",
          trustFacts: [
            "We do not keep your file.",
            "Every finding quotes your lease and names the law.",
            "Information, not legal advice.",
          ],
          how: "How it works",
          browseStates: "Or browse rules by state",
          faqQuestions: [
            "Is it free?",
            "Do you keep my lease?",
            "Is this legal advice?",
            "I already signed, can I still use it?",
            "I am a landlord, can I use it?",
          ],
        },
      ],
      [
        "es",
        {
          h1: "Revisa tu contrato.",
          lead: "Súbelo. Mira qué líneas pueden romper las reglas de tu estado, en palabras simples.",
          quiet: "Gratis. Sin cuenta. No guardamos tu archivo.",
          example: "Ejemplo",
          whatYouGet: "Lo que obtienes",
          sampleCta: "Ver el reporte de ejemplo completo",
          whatWeCheck: "Qué revisamos",
          topics: [
            "Depósito",
            "Entrada",
            "Reparaciones",
            "Cargos por pago tardío",
            "Terminar el contrato",
            "Aviso de desalojo",
          ],
          who: "Para quién es",
          whoLine: "Antes o después de firmar.",
          trust: "Por qué confiar",
          trustFacts: [
            "No guardamos tu archivo.",
            "Cada hallazgo cita tu contrato y nombra la ley.",
            "Información, no asesoría legal.",
          ],
          how: "Cómo funciona",
          browseStates: "O consulta las reglas por estado",
          faqQuestions: [
            "¿Es gratis?",
            "¿Guardan mi contrato?",
            "¿Esto es asesoría legal?",
            "Ya firmé, ¿aún puedo usarlo?",
            "Soy dueño, ¿puedo usarlo?",
          ],
        },
      ],
    ] as const) {
      window.history.pushState({}, "", "/");
      const view = renderWithLang(lang, <HomePage />);
      const main = screen.getByRole("main");
      const text = main.textContent ?? "";

      // (1) Hero + real product example built from FlagCard
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(expected.h1);
      expect(text).toContain(expected.lead);
      expect(text).toContain(expected.quiet);
      const heroExample = screen.getByTestId("home-hero-example");
      expect(heroExample.textContent).toContain(expected.example);
      expect(heroExample.textContent).toContain(lang === "en" ? "Your lease says" : "Tu contrato dice");
      expect(heroExample.textContent).toContain(lang === "en" ? "The law says" : "La ley dice");

      // (2) What you get: distinct lock-change sample finding using the same calm no-box editorial layout
      expect(screen.getByRole("heading", { level: 2, name: expected.whatYouGet })).toBeInTheDocument();
      const sampleFinding = screen.getByTestId("home-sample-finding");
      const sampleArticle = sampleFinding.querySelector("article") as HTMLElement;
      expect(sampleArticle.className).toContain("bg-transparent");
      expect(sampleArticle.className).not.toContain("bg-white");
      expect(sampleArticle.className).not.toContain("shadow-");
      expect(sampleFinding.textContent).toContain(lang === "en" ? "Sample" : "Ejemplo");
      expect(sampleFinding.textContent).toContain("Cal. Civ. Code § 789.3");
      expect(sampleFinding.textContent).not.toContain("$9,600");
      expect(heroExample.textContent).toContain("Cal. Civ. Code § 1950.5");
      expect(screen.getByRole("link", { name: expected.sampleCta })).toHaveAttribute("href", "/results/demo");
      expect(screen.queryByTestId("home-sample-video-slot")).not.toBeInTheDocument();

      // (3) What we check: 6 topics + one plain line under each
      expect(screen.getByRole("heading", { level: 2, name: expected.whatWeCheck })).toBeInTheDocument();
      for (const topic of expected.topics) {
        expect(text).toContain(topic);
      }
      expect(text).toContain(
        lang === "en"
          ? "How much, and when you get it back."
          : "Cuánto piden y cuándo te lo devuelven.",
      );

      // (4) Who it is for: navy Renting panel (no border/shadow) + cream 1px-border Landlord panel (no shadow)
      expect(screen.getByRole("heading", { level: 2, name: expected.who })).toBeInTheDocument();
      expect(text).toContain(expected.whoLine);
      const renterCard = screen.getByTestId("home-who-renter-card");
      expect(renterCard.className).toContain("bg-[var(--navy)]");
      expect(renterCard.className).not.toContain("shadow-");
      const landlordCard = screen.getByTestId("home-who-landlord-card");
      expect(landlordCard.className).toContain("bg-[var(--paper)]");
      expect(landlordCard.className).toContain("border ");
      expect(landlordCard.className).not.toContain("shadow-");
      expect(landlordCard.className).not.toContain("bg-[var(--burgundy)]");
      const renterBtn = screen.getByRole("link", {
        name: lang === "en" ? "Check as a renter" : "Revisar como inquilino",
      });
      expect(renterBtn).toHaveAttribute("href", "/check?role=renter");
      expect(renterBtn.className).toContain("bg-[var(--paper)]");
      expect(renterBtn.className).not.toContain("bg-[var(--sun)]");

      const landlordBtn = screen.getByRole("link", {
        name: lang === "en" ? "Check as a landlord" : "Revisar como dueño",
      });
      expect(landlordBtn).toHaveAttribute("href", "/check?role=landlord");
      expect(landlordBtn.className).toContain("bg-[var(--forest)]");

      // Only buttons and the single hero example card carry hard shadows inside main
      const shadowedInMain = Array.from(main.querySelectorAll("*")).filter(
        (el) => typeof el.className === "string" && el.className.includes("shadow-[var(--shadow-"),
      );
      for (const el of shadowedInMain) {
        const isButtonLike = el.tagName === "A" || el.tagName === "BUTTON";
        const isHeroExample = el.getAttribute("data-testid") === "home-hero-example";
        expect(isButtonLike || isHeroExample).toBe(true);
      }

      // Band rhythm: 9 full-width sections (the state map is tablet and desktop only), no two neighbours share a background
      const bands = Array.from(main.querySelectorAll("section[data-band]")).map((s) =>
        s.getAttribute("data-band"),
      );
      expect(bands).toEqual([
        "sun",
        "paper",
        "forest",
        "paper",
        "navy",
        "sun",
        "paper",
        "paper-2",
        "forest",
      ]);
      for (let i = 1; i < bands.length; i++) {
        expect(bands[i]).not.toBe(bands[i - 1]);
      }

      // (5) Why trust it: 3 short facts, no invented accuracy/count/audit/testimonial claims
      expect(screen.getByRole("heading", { level: 2, name: expected.trust })).toBeInTheDocument();
      for (const fact of expected.trustFacts) {
        expect(text).toContain(fact);
      }
      expect(text).not.toMatch(/99%|100% accurate|audited by lawyers|527|526/i);

      // (6) How it works includes "Or browse rules by state" link to /states.
      // (7) The state map band follows it, on tablet and desktop only.
      expect(main.querySelector("#state-coverage")).toHaveClass("hidden", "md:block");
      expect(screen.getByRole("link", { name: expected.browseStates })).toHaveAttribute(
        "href",
        "/states",
      );

      const html = main.innerHTML;
      expect(html.indexOf("what-you-get-heading")).toBeLessThan(html.indexOf("what-we-check-heading"));
      expect(html.indexOf("what-we-check-heading")).toBeLessThan(html.indexOf("who-heading"));
      expect(html.indexOf("who-heading")).toBeLessThan(html.indexOf("trust-heading"));
      expect(html.indexOf("trust-heading")).toBeLessThan(html.indexOf("how-heading"));
      expect(html.indexOf("how-heading")).toBeLessThan(html.indexOf("faq-heading"));
      expect(html.indexOf("faq-heading")).toBeLessThan(html.indexOf("closing-heading"));

      // (7) Five Q&As separated by 1px rules (no outer card or shadow)
      const faqList = screen.getByTestId("home-faq-list");
      expect(faqList.className).not.toContain("bg-white");
      expect(faqList.className).not.toContain("shadow-");
      for (const q of expected.faqQuestions) {
        expect(text).toContain(q);
      }

      // Zero axe violations
      const axeRes = await axe.run(view.container);
      expect(axeRes.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

      view.unmount();
    }
  });

  it("keeps the hero finding visible at all times during the 6s CSS-only loop and stays static under prefers-reduced-motion", () => {
    const css = fs.readFileSync(path.resolve(__dirname, "../../index.css"), "utf8");
    expect(css).toContain("@keyframes ctl-hero-demo-highlight");
    expect(css).toContain("@keyframes ctl-hero-demo-finding");
    expect(css).toMatch(/6s ease-in-out.*infinite/);

    // Finding keyframe must never hide the finding with opacity: 0
    const findingStart = css.indexOf("@keyframes ctl-hero-demo-finding");
    const findingEnd = css.indexOf(".ctl-hero-demo-highlight", findingStart);
    const findingKeyframe = css.slice(findingStart, findingEnd);
    expect(findingKeyframe).not.toMatch(/opacity:\s*0\b/);

    const reducedBlock = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reducedBlock).toContain(".ctl-hero-demo-highlight");
    expect(reducedBlock).toContain(".ctl-hero-demo-finding");
    expect(reducedBlock).toContain("opacity: 1");
  });

  it("preselects role from /check?role=landlord and skips the Who are you step cleanly", () => {
    window.history.pushState({}, "", "/check?state=CA&role=landlord");
    const view = renderWithLang("en", <CheckPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Have you signed it?");
    fireEvent.click(screen.getByRole("button", { name: "Not yet" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Upload your lease.");
    view.unmount();
  });
});
