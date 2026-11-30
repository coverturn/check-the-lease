import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import axe from "axe-core";
import fs from "node:fs";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { STATE_COLOR_KEY, getStateColorTheme } from "@/lib/state-colors";
import HomePage from "@/pages/home";
import CheckPage from "@/pages/check";
import StatesPage from "@/pages/states";
import StateDetailPage from "@/pages/state-detail";
import ResultsPage from "@/pages/results";
import HowItWorksPage from "@/pages/how-it-works";
import AboutPage from "@/pages/about";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

async function runAxeOn(url: string, ui: React.ReactElement) {
  window.history.pushState({}, "", url);
  const { container, unmount } = render(<LanguageProvider>{ui}</LanguageProvider>);
  const results = await axe.run(container, {
    rules: {
      // jsdom does not implement HTMLCanvasElement for colour computation;
      // colour contrast is verified explicitly below against tokens.css hex values.
      "color-contrast": { enabled: false },
    },
  });
  unmount();
  return results.violations;
}

describe("accessibility: axe-core & WCAG AA contrast", () => {
  it("passes axe-core with zero violations on Home (Sun & Navy hero)", async () => {
    expect(await runAxeOn("/", <HomePage />)).toEqual([]);
    expect(await runAxeOn("/?hero=navy", <HomePage />)).toEqual([]);
  });

  it("passes axe-core with zero violations on all /check steps", async () => {
    expect(await runAxeOn("/check?step=1", <CheckPage />)).toEqual([]);
    expect(await runAxeOn("/check?step=2&state=CA", <CheckPage />)).toEqual([]);
    expect(await runAxeOn("/check?step=3&state=CA", <CheckPage />)).toEqual([]);
    expect(await runAxeOn("/check?step=progress&state=CA", <CheckPage />)).toEqual([]);
  });

  it("passes axe-core with zero violations on States, State portal, Report, How it works, and About", async () => {
    expect(await runAxeOn("/states", <StatesPage />)).toEqual([]);
    expect(await runAxeOn("/states/ca", <StateDetailPage code="CA" />)).toEqual([]);
    expect(await runAxeOn("/results/demo", <ResultsPage id="demo" />)).toEqual([]);
    expect(await runAxeOn("/how-it-works", <HowItWorksPage />)).toEqual([]);
    expect(await runAxeOn("/about", <AboutPage />)).toEqual([]);
  }, 20000);

  it("verifies WCAG AA (>= 4.5:1) contrast for all brand surfaces and all 56 state map colours", () => {
    const tokensPath = path.resolve(__dirname, "../styles/tokens.css");
    const css = fs.readFileSync(tokensPath, "utf8");
    const vars = new Map<string, string>();
    for (const match of css.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9A-Fa-f]{6})/g)) {
      vars.set(match[1], match[2]);
    }

    const ink = vars.get("--ink")!;
    const ink2 = vars.get("--ink-2")!;
    const paper = vars.get("--paper")!;
    const paper2 = vars.get("--paper-2")!;
    const sun = vars.get("--sun")!;
    const navy = vars.get("--navy")!;
    const burgundy = vars.get("--burgundy")!;
    const clay = vars.get("--clay")!;
    const sage = vars.get("--sage")!;
    const action = vars.get("--action")!;

    const brandPairs: Array<[string, string, string]> = [
      ["ink on paper", ink, paper],
      ["ink-2 on paper", ink2, paper],
      ["ink on paper-2", ink, paper2],
      ["ink on sun (Hero Sun Yellow)", ink, sun],
      ["paper on navy (Hero Navy / Screen 2)", paper, navy],
      ["sun on navy (accent text)", sun, navy],
      ["paper on burgundy (High severity / errors)", paper, burgundy],
      ["ink on clay (Medium severity)", ink, clay],
      ["ink on sage", ink, sage],
      ["paper on action (primary button)", paper, action],
    ];

    for (const [label, fg, bg] of brandPairs) {
      const ratio = contrastRatio(fg, bg);
      expect(ratio, `${label} (${fg} on ${bg}) was ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }

    // Check every single state/territory map colour with its assigned foreground
    for (const code of Object.keys(STATE_COLOR_KEY)) {
      const theme = getStateColorTheme(code);
      const varName = `--map-${theme.key}`;
      const bg = vars.get(varName)!;
      const fg = theme.surface === "dark" ? paper : ink;
      const ratio = contrastRatio(fg, bg);
      expect(
        ratio,
        `State ${code} (${theme.surface} on ${varName}=${bg}) was ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
