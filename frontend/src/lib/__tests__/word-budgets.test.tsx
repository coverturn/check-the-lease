import { describe, it, expect, afterEach, vi } from "vitest";
import { render } from "@testing-library/react";
import { T, type TranslationKey } from "@/lib/translations";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { _setCoverageForTest } from "@/lib/coverage";
import { _setAuditedRuleFilesForTest } from "@/lib/states";
import HomePage from "@/pages/home";
import CheckPage from "@/pages/check";
import fakeCoverageFixture from "@/test/fixtures/audited/coverage.json";
import fakeWyFixture from "@/test/fixtures/audited/WY.json";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

export function countWords(text: string): number {
  const cleaned = text
    .replace(/[.,!?;:()[\]"'—–/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(" ").filter((token) => /[A-Za-z0-9]/.test(token)).length;
}

function keysWordCount(keys: TranslationKey[]): number {
  return countWords(keys.map((k) => T[k].en).join(" "));
}

describe("word budgets (Rule 2 from day-5c-restructure)", () => {
  afterEach(() => {
    _setCoverageForTest(null);
    _setAuditedRuleFilesForTest(null);
  });
  it("keeps Home Screen 1 at or under 25 words from string file and rendered DOM", () => {
    const screen1Keys: TranslationKey[] = [
      "home_h1_line1",
      "home_h1_line2",
      "home_lead",
      "home_cta",
      "home_quiet",
    ];
    const stringWords = keysWordCount(screen1Keys);
    expect(stringWords).toBeLessThanOrEqual(25);

    window.history.pushState({}, "", "/");
    const { container } = render(
      <LanguageProvider>
        <HomePage />
      </LanguageProvider>,
    );
    const screen1 = container.querySelector('main section[aria-labelledby="hero-heading"]');
    expect(screen1).not.toBeNull();
    const domWords = countWords(screen1?.textContent ?? "");
    expect(domWords).toBeLessThanOrEqual(25);
  });

  it("keeps whole Home page at or under 150 words (excluding nav and footer)", () => {
    const homeKeys: TranslationKey[] = [
      "home_h1_line1",
      "home_h1_line2",
      "home_lead",
      "home_cta",
      "home_quiet",
      "home_how_heading",
      "home_step1_title",
      "home_step2_title",
      "home_step3_title",
      "home_map_heading",
      "home_map_sub",
      "map_territories_label",
      "map_hover_hint",
    ];
    expect(keysWordCount(homeKeys)).toBeLessThanOrEqual(150);

    window.history.pushState({}, "", "/");
    const { container } = render(
      <LanguageProvider>
        <HomePage />
      </LanguageProvider>,
    );
    const main = container.querySelector("main");
    expect(main).not.toBeNull();
    const domWords = countWords(main?.textContent ?? "");
    expect(domWords).toBeLessThanOrEqual(150);
  });

  it("keeps each step of /check at or under 30 words from the string file", () => {
    // Step 1: progress indicator ("1 of 3") + heading + search label/placeholder + next button
    const step1Words =
      1 +
      keysWordCount([
        "check_step_of",
        "check_s1_heading",
        "check_s1_search",
        "check_s1_placeholder",
        "check_next",
      ]);
    expect(step1Words).toBeLessThanOrEqual(30);

    // Step 2: progress indicator ("2 of 3") + heading + FileDrop prompt & hint + Back & Next
    const step2Words =
      1 +
      keysWordCount([
        "check_step_of",
        "check_s2_heading",
        "filedrop_prompt",
        "check_s2_hint",
        "check_s2_keep",
        "check_back",
        "check_next",
      ]);
    expect(step2Words).toBeLessThanOrEqual(30);

    // Step 3: progress indicator ("3 of 3") + heading + 2 role pills + 2 stage pills + 4 checkboxes + Back + Skip + Submit
    const step3Words =
      1 +
      keysWordCount([
        "check_step_of",
        "check_s3_heading",
        "check_persp_renter",
        "check_persp_landlord",
        "check_stage_before",
        "check_stage_already",
        "check_opt_parent",
        "check_opt_aid",
        "check_opt_student",
        "check_opt_other",
        "check_back",
        "check_submit",
      ]);
    expect(step3Words).toBeLessThanOrEqual(30);

    // Also verify rendered DOM for Step 2 and Step 3 stays <= 30 words (using an audited state fixture)
    _setCoverageForTest(fakeCoverageFixture as never);
    _setAuditedRuleFilesForTest({ WY: fakeWyFixture as never });

    window.history.pushState({}, "", "/check?step=2&state=WY");
    const step2Render = render(
      <LanguageProvider>
        <CheckPage />
      </LanguageProvider>,
    );
    const step2Main = step2Render.container.querySelector("main");
    expect(countWords(step2Main?.textContent ?? "")).toBeLessThanOrEqual(30);
    step2Render.unmount();

    window.history.pushState({}, "", "/check?step=3&state=WY");
    const step3Render = render(
      <LanguageProvider>
        <CheckPage />
      </LanguageProvider>,
    );
    const step3Main = step3Render.container.querySelector("main");
    expect(countWords(step3Main?.textContent ?? "")).toBeLessThanOrEqual(30);
    step3Render.unmount();
  });
});
