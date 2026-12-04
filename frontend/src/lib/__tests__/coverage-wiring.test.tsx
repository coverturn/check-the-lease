import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import fs from "node:fs";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { _setCoverageForTest, getCoverageSummary } from "@/lib/coverage";
import { _setShowUnconfirmedForTest } from "@/lib/rule-loader";
import { _setAuditedRuleFilesForTest } from "@/lib/states";
import { USStateMap } from "@/components/USStateMap";
import HomePage from "@/pages/home";
import StatesPage from "@/pages/states";
import StateDetailPage from "@/pages/state-detail";
import ResultsPage from "@/pages/results";
import HowItWorksPage from "@/pages/how-it-works";
import HowItsBuiltPage from "@/pages/how-its-built";
import AboutPage from "@/pages/about";
import BuildLogPage from "@/pages/build-log";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

const FRONTEND_ROOT = path.resolve(__dirname, "../../..");

function collectFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__" || entry.name === "node_modules" || entry.name === "dist") {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, acc);
    } else if (/\.(ts|tsx|mjs|html)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

function renderWithLang(lang: "en" | "es", ui: React.ReactElement) {
  window.localStorage.setItem("ctl-lang", lang);
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe("coverage.json count wiring and zero hard-coded law counts", () => {
  afterEach(() => {
    _setCoverageForTest(null);
    _setShowUnconfirmedForTest(null);
    _setAuditedRuleFilesForTest(null);
    window.localStorage.setItem("ctl-lang", "en");
  });

  it("contains zero literal 527, 526, or hard-coded rule/place counts in source files and rendered pages", () => {
    const filesToScan = [
      ...collectFiles(path.join(FRONTEND_ROOT, "src/pages")),
      ...collectFiles(path.join(FRONTEND_ROOT, "src/components")),
      path.join(FRONTEND_ROOT, "src/lib/translations.ts"),
      path.join(FRONTEND_ROOT, "index.html"),
      path.join(FRONTEND_ROOT, "scripts/prerender.mjs"),
    ];

    const violations: string[] = [];
    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      { label: "literal 527", regex: /\b527\b/ },
      { label: "literal 526", regex: /\b526\b/ },
      {
        label: "hard-coded multi-rule count (EN)",
        regex: /\b(?:[2-9]\d|\d{3,})\s+(?:renter\s+|confirmed\s+)?rules\b/i,
      },
      {
        label: "hard-coded multi-rule count (ES)",
        regex: /\b(?:[2-9]\d|\d{3,})\s+reglas\b/i,
      },
      {
        label: "hard-coded 56 places claim",
        regex: /\b56\s+(?:states|places|jurisdictions|estados|lugares)\b/i,
      },
    ];

    for (const file of filesToScan) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(FRONTEND_ROOT, file);
      for (const { label, regex } of forbiddenPatterns) {
        const match = content.match(regex);
        if (match) {
          violations.push(`${rel}: matched ${label} ("${match[0]}")`);
        }
      }
    }

    expect(violations).toEqual([]);

    // Also render all main pages in both English and Spanish and assert zero literal 527/526
    const routes: Array<{ name: string; url: string; ui: React.ReactElement }> = [
      { name: "Home", url: "/", ui: <HomePage /> },
      { name: "States", url: "/states", ui: <StatesPage /> },
      { name: "State CA", url: "/states/ca", ui: <StateDetailPage /> },
      { name: "State TX", url: "/states/tx", ui: <StateDetailPage /> },
      { name: "Results demo", url: "/results/demo", ui: <ResultsPage id="demo" /> },
      { name: "How it works", url: "/how-it-works", ui: <HowItWorksPage /> },
      { name: "How it's built", url: "/how-its-built", ui: <HowItsBuiltPage /> },
      { name: "About", url: "/about", ui: <AboutPage /> },
      { name: "Build log", url: "/build-log", ui: <BuildLogPage /> },
    ];

    for (const lang of ["en", "es"] as const) {
      for (const route of routes) {
        window.history.pushState({}, "", route.url);
        const { container, unmount } = renderWithLang(lang, route.ui);
        const text = container.textContent ?? "";
        expect(text, `${route.name} (${lang}) should not contain 527`).not.toMatch(/\b527\b/);
        expect(text, `${route.name} (${lang}) should not contain 526`).not.toMatch(/\b526\b/);
        unmount();
      }
    }
  });

  it("reads State guides headline and developer counts from coverage.json in English and Spanish", () => {
    const initial = getCoverageSummary();
    expect(initial.placesWithConfirmed).toBe(0);
    expect(initial.confirmedRules).toBe(0);

    // Default mock coverage in EN (zero confirmed until an audited export exists)
    window.history.pushState({}, "", "/states");
    let view = renderWithLang("en", <StatesPage />);
    expect(screen.getByTestId("states-coverage-lead")).toHaveTextContent(
      "We are still checking rules. Free legal help is below.",
    );
    view.unmount();

    // Default mock coverage in ES
    view = renderWithLang("es", <StatesPage />);
    expect(screen.getByTestId("states-coverage-lead")).toHaveTextContent(
      "Todavía estamos revisando las reglas. La ayuda legal gratis está abajo.",
    );
    view.unmount();

    // Swap coverage to custom counts and verify both EN, ES, and /how-its-built update dynamically
    _setCoverageForTest({
      places_with_confirmed: 3,
      confirmed_rules: 19,
      places: {
        CA: { confirmed: 7, not_confirmed: 0, retired: 0, last_checked: "2026-12-01" },
        NY: { confirmed: 8, not_confirmed: 1, retired: 0, last_checked: "2026-12-01" },
        WA: { confirmed: 4, not_confirmed: 2, retired: 0, last_checked: "2026-12-01" },
      },
    });

    view = renderWithLang("en", <StatesPage />);
    expect(screen.getByTestId("states-coverage-lead")).toHaveTextContent(
      "19 confirmed rules in 3 places. Free legal help for every state.",
    );
    view.unmount();

    view = renderWithLang("es", <StatesPage />);
    expect(screen.getByTestId("states-coverage-lead")).toHaveTextContent(
      "19 reglas confirmadas en 3 lugares. Ayuda legal gratis en cada estado.",
    );
    view.unmount();

    window.history.pushState({}, "", "/how-its-built");
    view = renderWithLang("en", <HowItsBuiltPage />);
    expect(view.container.textContent).toContain("19 confirmed rules");
    expect(view.container.textContent).toContain("3 places");
    view.unmount();

    // Zero confirmed coverage across the whole dataset
    _setCoverageForTest({ places_with_confirmed: 0, confirmed_rules: 0, places: {} });
    window.history.pushState({}, "", "/states");
    view = renderWithLang("en", <StatesPage />);
    expect(screen.getByTestId("states-coverage-lead")).toHaveTextContent(
      "We are still checking rules. Free legal help is below.",
    );
    view.unmount();

    view = renderWithLang("es", <StatesPage />);
    expect(screen.getByTestId("states-coverage-lead")).toHaveTextContent(
      "Todavía estamos revisando las reglas. La ayuda legal gratis está abajo.",
    );
    view.unmount();
  });

  it("handles zero-confirmed places honestly in EN and ES (hides rule list unless SHOW_UNCONFIRMED is true)", async () => {
    _setShowUnconfirmedForTest(false);
    window.history.pushState({}, "", "/states/tx");

    // English zero-confirmed state
    let view = renderWithLang("en", <StateDetailPage />);
    const noticeEn = screen.getByTestId("law-check-status");
    expect(noticeEn).toHaveTextContent("We are still checking the rules for Texas.");
    const helpLinkEn = within(noticeEn).getByRole("link", { name: /see free legal help/i });
    expect(helpLinkEn).toHaveAttribute("href", "#legalaid-heading");
    expect(screen.queryAllByTestId("rule-check-status")).toHaveLength(0);
    expect(screen.queryAllByRole("button", { name: /see the law/i })).toHaveLength(0);

    // Zero axe-core violations on zero-confirmed state page
    const axeRes = await axe.run(view.container);
    expect(axeRes.violations).toEqual([]);
    view.unmount();

    // Spanish zero-confirmed state
    view = renderWithLang("es", <StateDetailPage />);
    const noticeEs = screen.getByTestId("law-check-status");
    expect(noticeEs).toHaveTextContent("Todavía estamos revisando las reglas de Texas.");
    const helpLinkEs = within(noticeEs).getByRole("link", { name: /ver ayuda legal gratis/i });
    expect(helpLinkEs).toHaveAttribute("href", "#legalaid-heading");
    expect(screen.queryAllByTestId("rule-check-status")).toHaveLength(0);
    expect(screen.queryAllByRole("button", { name: /ver la ley/i })).toHaveLength(0);
    view.unmount();

    // When SHOW_UNCONFIRMED is true, draft rules render with the unchecked notice and legal help link
    _setShowUnconfirmedForTest(true);
    view = renderWithLang("en", <StateDetailPage />);
    const noticePreview = screen.getByTestId("law-check-status");
    expect(within(noticePreview).getByRole("link", { name: /see free legal help/i })).toHaveAttribute(
      "href",
      "#legalaid-heading",
    );
    expect(screen.getAllByTestId("rule-check-status").length).toBeGreaterThan(0);
    view.unmount();
  });

  it("shows map and place list coverage status and hides the Confirmed legend when zero places are confirmed", async () => {
    window.history.pushState({}, "", "/states");
    let view = renderWithLang("en", <StatesPage />);

    // With zero confirmed places, neither legend claims "Confirmed"
    expect(screen.queryByTestId("map-status-legend")).not.toBeInTheDocument();
    expect(screen.queryByTestId("states-status-legend")).not.toBeInTheDocument();

    // Default mock coverage: every place card starts as Being checked with solid border (no border-dashed)
    const gridDefault = screen.getByTestId("states-grid");
    const caCardDefault = gridDefault.querySelector('a[href="/states/ca"]') as HTMLElement;
    const txCardDefault = gridDefault.querySelector('a[href="/states/tx"]') as HTMLElement;
    expect(caCardDefault.getAttribute("data-coverage-status")).toBe("being_checked");
    expect(caCardDefault).not.toHaveTextContent("Being checked");
    expect(caCardDefault.className).not.toContain("border-dashed");
    expect(txCardDefault.getAttribute("data-coverage-status")).toBe("being_checked");
    expect(txCardDefault).not.toHaveTextContent("Being checked");
    view.unmount();

    // When coverage.json reports confirmed places, legends and place cards show Confirmed + count
    _setCoverageForTest({
      places_with_confirmed: 1,
      confirmed_rules: 7,
      places: {
        CA: { confirmed: 7, not_confirmed: 3, retired: 0, last_checked: "2026-12-01" },
        TX: { confirmed: 0, not_confirmed: 10, retired: 0, last_checked: null },
      },
    });
    view = renderWithLang("en", <StatesPage />);
    expect(screen.getByTestId("map-status-legend")).toHaveTextContent("Confirmed");
    expect(screen.getByTestId("map-status-legend")).toHaveTextContent("Being checked");
    expect(screen.getByTestId("states-status-legend")).toHaveTextContent("Confirmed");
    expect(screen.getByTestId("states-status-legend")).toHaveTextContent("Being checked");
    const grid = screen.getByTestId("states-grid");
    const caCard = grid.querySelector('a[href="/states/ca"]') as HTMLElement;
    const txCard = grid.querySelector('a[href="/states/tx"]') as HTMLElement;
    expect(caCard.getAttribute("data-coverage-status")).toBe("confirmed");
    expect(caCard).toHaveTextContent("Confirmed · 7");
    expect(txCard.getAttribute("data-coverage-status")).toBe("being_checked");
    expect(txCard).not.toHaveTextContent("Being checked");

    const axeRes = await axe.run(view.container);
    expect(axeRes.violations).toEqual([]);
    view.unmount();

    // Spanish legends and place card labels
    view = renderWithLang("es", <StatesPage />);
    expect(screen.getByTestId("map-status-legend")).toHaveTextContent("Confirmado");
    expect(screen.getByTestId("map-status-legend")).toHaveTextContent("En revisión");
    expect(screen.getByTestId("states-status-legend")).toHaveTextContent("Confirmado");
    expect(screen.getByTestId("states-status-legend")).toHaveTextContent("En revisión");

    const gridEs = screen.getByTestId("states-grid");
    expect(gridEs.querySelector('a[href="/states/ca"]')).toHaveTextContent("Confirmado · 7");
    expect(gridEs.querySelector('a[href="/states/tx"]')).not.toHaveTextContent("En revisión");
    view.unmount();

    // Standalone USStateMap updates territory/state status when coverage changes
    _setCoverageForTest({
      places_with_confirmed: 1,
      confirmed_rules: 4,
      places: {
        PR: { confirmed: 4, not_confirmed: 0, retired: 0, last_checked: "2026-12-01" },
      },
    });
    const mapView = renderWithLang("en", <USStateMap onStateClick={() => {}} />);
    const prBtn = screen.getByRole("button", { name: /Puerto Rico/i });
    const guBtn = screen.getByRole("button", { name: /Guam/i });
    expect(prBtn.getAttribute("data-coverage-status")).toBe("confirmed");
    expect(guBtn.getAttribute("data-coverage-status")).toBe("being_checked");
    mapView.unmount();
  });

  it("shows Last checked <date> directly on each confirmed rule card in EN and ES (audited only)", () => {
    // Without an audited export, fallback CA shows zero Last checked dates
    _setShowUnconfirmedForTest(false);
    window.history.pushState({}, "", "/states/ca");
    let view = renderWithLang("en", <StateDetailPage />);
    expect(screen.queryAllByTestId("rule-last-checked")).toHaveLength(0);
    view.unmount();

    // Audited fake sample data with distinct confirmed vs unconfirmed rules
    _setShowUnconfirmedForTest(true);
    _setAuditedRuleFilesForTest({
      WY: {
        state: "WY",
        last_checked: "2026-12-01",
        rules: [
          {
            id: "fake.WY.001",
            plain: { en: "Fake confirmed rule one.", es: "Regla confirmada uno." },
            full: "Fake confirmed rule one full text.",
            citation: "Fake Code § 1",
            last_checked: "2026-12-01",
            status: "confirmed",
          },
          {
            id: "fake.WY.002",
            plain: { en: "Fake unconfirmed rule two.", es: "Regla sin confirmar dos." },
            full: "Fake unconfirmed rule two full text.",
            citation: "Fake Code § 2",
            status: "not_confirmed",
          },
        ],
      },
    });

    window.history.pushState({}, "", "/states/wy");
    view = renderWithLang("en", <StateDetailPage />);
    const wyDatesEn = screen.getAllByTestId("rule-last-checked");
    // Only the confirmed rule shows Last checked <date>
    expect(wyDatesEn).toHaveLength(1);
    expect(wyDatesEn[0]).toHaveTextContent("Last checked December 1, 2026");
    view.unmount();

    view = renderWithLang("es", <StateDetailPage />);
    const wyDatesEs = screen.getAllByTestId("rule-last-checked");
    expect(wyDatesEs).toHaveLength(1);
    expect(wyDatesEs[0]).toHaveTextContent("Última revisión: 1 de diciembre de 2026");
    view.unmount();
  });
});
