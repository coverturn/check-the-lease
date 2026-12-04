import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { FEATURE_FLAGS } from "@/lib/feature-flags";
import ResultsPage from "@/pages/results";
import CheckPage from "@/pages/check";
import HomePage from "@/pages/home";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

const FRONTEND_ROOT = path.resolve(__dirname, "../../..");

function renderWithLang(lang: "en" | "es", ui: React.ReactElement) {
  window.localStorage.setItem("ctl-lang", lang);
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe("Parts 1 to 4: restructured results, 'before you sign' removal, two one-tap questions, and flagged-off slot", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.pushState({}, "", "/");
  });

  it("Part 1 & 4: renders results in exact order (verdict -> glance -> findings -> missing -> action block -> ask -> feedback), with optional location/cost, single disclaimer at top and foot, and flagged-off email slot", () => {
    expect(FEATURE_FLAGS.emailPrivateLink).toBe(false);

    window.history.pushState({}, "", "/results/demo");
    const view = renderWithLang("en", <ResultsPage id="demo" />);

    // (a) Verdict: always brand forest green band, cream text, no maroon anywhere on this page
    const verdictBand = screen.getByTestId("results-verdict-band");
    expect(verdictBand.getAttribute("data-verdict-tone")).toBe("forest");
    expect(verdictBand.className).toContain("bg-[var(--forest)]");
    expect(screen.getByTestId("report-print-meta")).toHaveTextContent("California · Sample report");
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent?.trim()).toMatch(/^We found 3 things to check, including 2 high risk\.$/);
    expect(h1.className).toContain("ctl-display");
    expect(h1.className).toContain("text-[var(--on-dark)]");
    expect(screen.getByTestId("results-counts-line").textContent?.replace(/\s+/g, " ").trim()).toContain(
      "2 high risk",
    );
    expect(screen.getByTestId("results-counts-line").textContent).toContain("1 medium");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();

    const disclaimerHits = screen.getAllByText(/information, not legal advice\./i);
    expect(disclaimerHits).toHaveLength(2); // Once at verdict, once in footer

    // Not-confirmed warning once per page as plain cream text inside the forest band (no box) with Find free legal help link
    const unconfirmedBanners = screen.getAllByTestId("report-unconfirmed-banner");
    expect(unconfirmedBanners).toHaveLength(1);
    expect(unconfirmedBanners[0].className).not.toContain("bg-[var(--paper)]");
    expect(unconfirmedBanners[0].className).not.toContain("border-2");
    expect(unconfirmedBanners[0]).toHaveTextContent(
      "We have not finished checking California's rules. Use this report to ask questions, not to make decisions.",
    );
    expect(unconfirmedBanners[0].querySelector("p")?.className).toContain("ctl-body");
    expect(
      within(unconfirmedBanners[0]).getByRole("link", { name: /find free legal help/i }),
    ).toHaveAttribute("href", "/states/ca#legalaid-heading");
    expect(screen.queryByTestId("flag-verification-line")).not.toBeInTheDocument();

    // Order in DOM: verdict -> terms -> flags -> missing -> actions; no maroon anywhere in main
    const main = screen.getByRole("main");
    const mainHtml = main.innerHTML;
    expect(mainHtml).not.toContain("--burgundy");
    const posVerdict = mainHtml.indexOf("results-heading");
    const posTerms = mainHtml.indexOf("section-terms");
    const posFlags = mainHtml.indexOf("section-flags");
    const posMissing = mainHtml.indexOf("section-missing");
    const posActions = mainHtml.indexOf("section-actions");
    expect(posVerdict).toBeLessThan(posTerms);
    expect(posTerms).toBeLessThan(posFlags);
    expect(posFlags).toBeLessThan(posMissing);
    expect(posMissing).toBeLessThan(posActions);
    expect(FEATURE_FLAGS.liveAsk).toBe(false);
    expect(main.querySelector("#section-ask")).toBeNull();

    // (b) Your lease at a glance: ruled list between two 1px ink rules, NO card, NO shadow
    expect(screen.getByRole("heading", { level: 2, name: /your lease at a glance/i })).toBeInTheDocument();
    const glanceList = screen.getByTestId("results-glance-list");
    expect(glanceList.className).toContain("border-y");
    expect(glanceList.className).not.toContain("bg-white");
    expect(glanceList.className).not.toContain("shadow-");
    expect(main.textContent).toContain("$3,200/mo");
    expect(main.textContent).toContain("$9,600");
    expect(main.textContent).toContain("12 months");
    expect(main.textContent).toContain("No notice");

    // (c) Findings: plain editorial layout (no cards, no shadows, no tints, no side stripes, AA risk text + dot)
    const articles = Array.from(main.querySelectorAll("#section-flags article"));
    expect(articles).toHaveLength(3);
    expect(articles[0].className).toContain("bg-transparent");
    expect(articles[0].className).not.toContain("bg-white");
    expect(articles[0].className).not.toContain("border-l-[6px]");
    expect(within(articles[0] as HTMLElement).getByTestId("finding-status-label").className).toContain(
      "bg-[var(--risk-high)]",
    );
    expect(within(articles[0] as HTMLElement).getByTestId("finding-lease-panel").className).not.toContain(
      "bg-[var(--tint-sun)]",
    );
    expect(within(articles[0] as HTMLElement).getByTestId("finding-law-panel").className).not.toContain(
      "bg-[var(--tint-law)]",
    );
    expect(within(articles[2] as HTMLElement).getByTestId("finding-status-label").className).toContain(
      "bg-[var(--risk-medium)]",
    );
    expect(main.textContent).not.toMatch(/MATCH:\s*NOT SURE/i);
    expect(screen.queryByRole("button", { name: /show why/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /show more/i })).not.toBeInTheDocument();

    // Finding 1 has a location but no "Could cost:" (a deposit is refundable, so it is not a cost);
    // its What to do names the two-month small-landlord exception.
    expect(within(articles[0] as HTMLElement).getByTestId("finding-location")).toHaveTextContent("Section 3");
    expect(within(articles[0] as HTMLElement).queryByTestId("finding-cost")).not.toBeInTheDocument();
    expect(articles[0].textContent).toContain("Some small landlords may ask for two months");
    expect(within(articles[1] as HTMLElement).getByTestId("finding-location")).toHaveTextContent("Section 5");
    expect(within(articles[1] as HTMLElement).queryByTestId("finding-cost")).not.toBeInTheDocument();

    // At most one "Find free legal help" link per card
    for (const article of articles) {
      const helpLinks = within(article as HTMLElement).queryAllByRole("link", {
        name: /find free legal help/i,
      });
      expect(helpLinks.length).toBeLessThanOrEqual(1);
    }

    // (e) Next steps: ruled section on cream page, ONLY hard shadow in main is the forest Copy message button
    const actions = main.querySelector("#section-actions") as HTMLElement;
    expect(actions.className).toContain("border-t");
    expect(actions.className).not.toContain("bg-[var(--navy)]");
    const hardShadowEls = Array.from(main.querySelectorAll("*")).filter(
      (el) => typeof el.className === "string" && el.className.includes("shadow-[var(--shadow-"),
    );
    expect(hardShadowEls).toHaveLength(1);
    expect(hardShadowEls[0].textContent).toMatch(/copy message/i);
    const renterDraft = (document.getElementById("landlord-message-draft") as HTMLTextAreaElement).value;
    expect(renterDraft.startsWith("Hi. I have a few questions about the lease:")).toBe(true);
    expect(renterDraft).not.toContain("(rules not confirmed yet)");
    expect(within(actions).getByRole("button", { name: /copy message/i })).toBeInTheDocument();
    expect(within(actions).getByRole("button", { name: /save as pdf/i })).toBeInTheDocument();
    expect(within(actions).getByRole("link", { name: /check my lease/i })).toBeInTheDocument();
    expect(actions.textContent).toContain("Free. No account. File not kept.");
    expect(screen.queryByTestId("email-private-link-slot")).not.toBeInTheDocument();
    expect(actions.textContent).not.toMatch(/email me a private link/i);

    view.unmount();
  });

  it("Part 2: removes 'before you sign' and 'antes de firmar' across Home, index.html, translations, and App", () => {
    for (const rel of [
      "index.html",
      "src/App.tsx",
      "src/pages/terms.tsx",
      "scripts/prerender.mjs",
    ]) {
      const content = fs.readFileSync(path.join(FRONTEND_ROOT, rel), "utf8");
      expect(content, `${rel} should not contain 'before you sign'`).not.toMatch(/before you sign/i);
      expect(content, `${rel} should not contain 'antes de firmar'`).not.toMatch(/antes de firmar/i);
    }

    for (const [lang, expectedH1] of [
      ["en", "Check your lease."],
      ["es", "Revisa tu contrato."],
    ] as const) {
      window.history.pushState({}, "", "/");
      const view = renderWithLang(lang, <HomePage />);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(expectedH1);
      expect(document.title).not.toMatch(/before you sign|antes de firmar/i);
      view.unmount();
    }
  });

  it("Part 3: tailors What to do and copy message for not-signed renter, signed renter, and landlord in EN and ES", () => {
    // 1. Check flow one-tap questions appear before upload in EN and ES
    for (const [lang, labels] of [
      [
        "en",
        {
          signedQ: "Have you signed it?",
          yes: "Already signed",
          roleQ: "Who are you?",
          landlord: "I am the landlord",
          uploadH1: "Upload your lease.",
        },
      ],
      [
        "es",
        {
          signedQ: "¿Ya lo firmaste?",
          yes: "Ya lo firmé",
          roleQ: "¿Quién eres?",
          landlord: "Soy el dueño",
          uploadH1: "Sube tu contrato.",
        },
      ],
    ] as const) {
      window.history.pushState({}, "", "/check?state=CA");
      const view = renderWithLang(lang, <CheckPage />);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(labels.signedQ);
      fireEvent.click(screen.getByRole("button", { name: labels.yes }));
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(labels.roleQ);
      fireEvent.click(screen.getByRole("button", { name: labels.landlord }));
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(labels.uploadH1);
      view.unmount();
    }

    // 2. Signed + renter (EN & ES): exact wording, NEVER says void or unenforceable
    for (const [lang, expectedAction] of [
      ["en", "Signing does not change what the law says. Get free legal help before you act."],
      ["es", "Firmar no cambia lo que dice la ley. Busca ayuda legal gratis antes de actuar."],
    ] as const) {
      window.history.pushState({}, "", "/results/demo?stage=already&role=renter");
      const view = renderWithLang(lang, <ResultsPage id="demo" />);
      const actions = screen.getAllByTestId("finding-what-to-do");
      expect(actions.length).toBe(3);
      for (const block of actions) {
        expect(block.textContent).toContain(expectedAction);
      }
      const mainText = screen.getByRole("main").textContent ?? "";
      expect(mainText).not.toMatch(/\b(void|unenforceable|inválid|nul[oa])\b/i);
      view.unmount();
    }

    // 3. Landlord (EN & ES): exact wording, copy message is notes for lawyer (NOT to a tenant), never drafts replacement clause
    for (const [lang, expectedAction, expectedDraftPrefix] of [
      [
        "en",
        "This clause may not match the law. Check it with a lawyer before you rely on it.",
        "Notes for my lawyer",
      ],
      [
        "es",
        "Esta cláusula podría no coincidir con la ley. Revísala con un abogado antes de usarla.",
        "Notas para mi abogado",
      ],
    ] as const) {
      window.history.pushState({}, "", "/results/demo?stage=before&role=landlord");
      const view = renderWithLang(lang, <ResultsPage id="demo" />);
      const actions = screen.getAllByTestId("finding-what-to-do");
      expect(actions.length).toBe(3);
      for (const block of actions) {
        expect(block.textContent).toContain(expectedAction);
      }
      const draft = (document.getElementById("landlord-message-draft") as HTMLTextAreaElement).value;
      expect(draft).toContain(expectedDraftPrefix);
      expect(draft).not.toMatch(/^Hi\.|^Hola\.|Dear tenant|replace with/i);
      view.unmount();
    }
  });
});
