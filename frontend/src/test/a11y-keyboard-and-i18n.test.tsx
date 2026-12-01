import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { _setAuditedRuleFilesForTest } from "@/lib/states";
import { FlagCard } from "@/components/ds";
import HomePage from "@/pages/home";
import CheckPage from "@/pages/check";
import StatesPage from "@/pages/states";
import StateDetailPage from "@/pages/state-detail";
import ResultsPage from "@/pages/results";
import HowItWorksPage from "@/pages/how-it-works";
import HowItsBuiltPage from "@/pages/how-its-built";
import AboutPage from "@/pages/about";
import BuildLogPage from "@/pages/build-log";
import NotFoundPage from "@/pages/not-found";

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

async function expectZeroAxe(container: HTMLElement, label: string) {
  const results = await axe.run(container);
  const summary = results.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.html).join("; ")})`,
  );
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

describe("accessibility: bilingual axe-core, keyboard report tabs, and two-level rule view", () => {
  afterEach(() => {
    _setAuditedRuleFilesForTest(null);
    window.localStorage.setItem("ctl-lang", "en");
  });

  it("passes axe-core with zero violations on every route in BOTH English and Spanish", async () => {
    const routes: Array<{ name: string; url: string; ui: React.ReactElement }> = [
      { name: "Home", url: "/", ui: <HomePage /> },
      { name: "Check 1", url: "/check?step=1", ui: <CheckPage /> },
      { name: "Check 2", url: "/check?step=2&state=CA", ui: <CheckPage /> },
      { name: "Check 3", url: "/check?step=3&state=CA", ui: <CheckPage /> },
      { name: "Check Progress", url: "/check?step=progress&state=CA", ui: <CheckPage /> },
      { name: "States", url: "/states", ui: <StatesPage /> },
      { name: "State CA", url: "/states/ca", ui: <StateDetailPage /> },
      { name: "State TX", url: "/states/tx", ui: <StateDetailPage /> },
      { name: "State Not Found", url: "/states/zz", ui: <StateDetailPage /> },
      { name: "Results Demo", url: "/results/demo", ui: <ResultsPage id="demo" /> },
      { name: "Results Clean", url: "/results/demo?view=clean", ui: <ResultsPage id="demo" /> },
      { name: "Results Error", url: "/results/demo?view=error", ui: <ResultsPage id="demo" /> },
      { name: "How it works", url: "/how-it-works", ui: <HowItWorksPage /> },
      { name: "How it's built", url: "/how-its-built", ui: <HowItsBuiltPage /> },
      { name: "About", url: "/about", ui: <AboutPage /> },
      { name: "Build log", url: "/build-log", ui: <BuildLogPage /> },
      { name: "Not found", url: "/nope", ui: <NotFoundPage /> },
    ];

    for (const lang of ["en", "es"] as const) {
      for (const route of routes) {
        window.history.pushState({}, "", route.url);
        const { container, unmount } = renderWithLang(lang, route.ui);
        await expectZeroAxe(container, `${route.name} (${lang})`);
        unmount();
      }
    }
  }, 60000);

  it("supports keyboard arrow, Home, End, and Enter navigation on report tabs with ARIA state", () => {
    window.history.pushState({}, "", "/results/demo");
    const { unmount } = renderWithLang("en", <ResultsPage id="demo" />);

    const tablists = screen.getAllByRole("tablist");
    expect(tablists.length).toBeGreaterThanOrEqual(2);

    // Mobile horizontal tablist
    const horizontalTabs = Array.from(tablists[0].querySelectorAll<HTMLElement>('[role="tab"]'));
    expect(horizontalTabs.length).toBe(5);
    expect(horizontalTabs[0]).toHaveAttribute("aria-selected", "true");
    expect(horizontalTabs[0]).toHaveAttribute("tabindex", "0");
    expect(horizontalTabs[1]).toHaveAttribute("tabindex", "-1");

    // ArrowRight moves selection and focus to tab 2 (Key facts)
    horizontalTabs[0].focus();
    fireEvent.keyDown(horizontalTabs[0], { key: "ArrowRight" });
    expect(horizontalTabs[1]).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(horizontalTabs[1]);

    // End jumps to last tab (Ask)
    fireEvent.keyDown(horizontalTabs[1], { key: "End" });
    expect(horizontalTabs[4]).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(horizontalTabs[4]);

    // Home returns to first tab
    fireEvent.keyDown(horizontalTabs[4], { key: "Home" });
    expect(horizontalTabs[0]).toHaveAttribute("aria-selected", "true");

    // ArrowRight then Enter moves focus to target section heading
    fireEvent.keyDown(horizontalTabs[0], { key: "ArrowRight" });
    fireEvent.keyDown(horizontalTabs[1], { key: "Enter" });
    expect(document.activeElement).toBe(document.getElementById("terms-heading"));

    // Desktop vertical tablist supports ArrowDown/ArrowUp
    const verticalTabs = Array.from(tablists[1].querySelectorAll<HTMLElement>('[role="tab"]'));
    verticalTabs[1].focus();
    fireEvent.keyDown(verticalTabs[1], { key: "ArrowDown" });
    expect(verticalTabs[2]).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(verticalTabs[2]);

    unmount();
  });

  it("supports keyboard and screen-reader disclosure (aria-expanded + aria-controls) on two-level rule view", () => {
    _setAuditedRuleFilesForTest({
      WY: {
        state: "WY",
        last_checked: "2026-12-01",
        rules: [
          {
            id: "fake.WY.001",
            plain: { en: "Fake short deposit rule.", es: "Regla corta de prueba." },
            full: "Fake full rule sentence one. Fake full rule sentence two.",
            citation: "Fake Stat. § 10-1",
            quotes: [{ text: "Exact fake statutory quote.", section: "§ 10-1(a)" }],
            source_url: "https://example.gov/wy-fake",
            last_checked: "2026-12-01",
            status: "confirmed",
          },
        ],
      },
    });

    // 1. State page two-level rule card
    window.history.pushState({}, "", "/states/wy");
    const stateView = renderWithLang("en", <StateDetailPage />);
    const seeLawBtn = screen.getByRole("button", { name: /^See the law$/i });
    expect(seeLawBtn).toHaveAttribute("aria-expanded", "false");
    const panelId = seeLawBtn.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();

    fireEvent.click(seeLawBtn);
    expect(seeLawBtn).toHaveAttribute("aria-expanded", "true");
    const panel = document.getElementById(panelId!);
    expect(panel).not.toBeNull();
    expect(panel?.textContent).toContain("Fake full rule sentence two.");
    expect(panel?.textContent).toContain("Exact fake statutory quote.");
    const officialLink = screen.getByRole("link", { name: /read the official page/i });
    expect(officialLink).toHaveAttribute("href", "https://example.gov/wy-fake");
    stateView.unmount();

    // 2. Report FlagCard two-level rule disclosure
    const flagView = renderWithLang(
      "en",
      <FlagCard
        severity="high"
        title="Fake deposit headline."
        quote="Fake lease quote."
        stateCode="WY"
        ruleId="fake.WY.001"
      />,
    );
    const showWhyBtn = screen.getByRole("button", { name: /show why/i });
    expect(showWhyBtn).toHaveAttribute("aria-expanded", "false");
    const detailsId = showWhyBtn.getAttribute("aria-controls");
    expect(detailsId).toBeTruthy();

    fireEvent.click(showWhyBtn);
    expect(showWhyBtn).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(detailsId!)).not.toBeNull();

    const citBtn = screen.getByRole("button", { name: /Fake Stat\. § 10-1/i });
    expect(citBtn).toHaveAttribute("aria-expanded", "false");
    const citPanelId = citBtn.getAttribute("aria-controls");
    expect(citPanelId).toBeTruthy();

    fireEvent.click(citBtn);
    expect(citBtn).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(citPanelId!)?.textContent).toContain("Exact fake statutory quote.");
    flagView.unmount();
  });
});
