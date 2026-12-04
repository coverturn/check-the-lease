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
    .replace(/([A-Za-z])['’]([A-Za-z])/g, "$1$2")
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
  it("keeps Home Hero pitch copy at or under 25 words from string file and rendered DOM", () => {
    const screen1Keys: TranslationKey[] = [
      "home_h1_line1",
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
    // Measure the hero pitch column (excluding the real product example preview built from FlagCard)
    const pitchCol = screen1?.querySelector("div > div:first-child");
    expect(pitchCol).not.toBeNull();
    // The preview notice is a required honesty line, not pitch copy, so it is counted separately.
    const previewLine = pitchCol?.querySelector('[data-testid="home-preview-line"]');
    expect(previewLine?.textContent).toBe("Preview: we have not confirmed any state's rules yet.");
    const domWords =
      countWords(pitchCol?.textContent ?? "") - countWords(previewLine?.textContent ?? "");
    expect(domWords).toBeLessThanOrEqual(25);
  });

  it("keeps the 9-section Home page concise (each section crisp and total <= 450 words excluding nav and footer)", () => {
    const homeKeys: TranslationKey[] = [
      "home_h1_line1",
      "home_lead",
      "home_cta",
      "home_quiet",
      "home_what_you_get_heading",
      "home_sample_link",
      "home_what_we_check_heading",
      "home_topic_deposit",
      "home_topic_entry",
      "home_topic_repairs",
      "home_topic_late_fees",
      "home_topic_ending",
      "home_topic_eviction",
      "home_who_heading",
      "home_who_line",
      "home_who_renter_title",
      "home_who_renter_body",
      "home_who_landlord_title",
      "home_who_landlord_body",
      "home_trust_heading",
      "home_trust_1",
      "home_trust_2",
      "home_trust_3",
      "home_how_heading",
      "home_step1_title",
      "home_step2_signed_title",
      "home_step3_role_title",
      "home_step2_title",
      "home_browse_states_link",
      "home_faq_heading",
      "home_faq_1_q",
      "home_faq_1_a",
      "home_faq_2_q",
      "home_faq_2_a",
      "home_faq_3_q",
      "home_faq_3_a",
      "home_faq_4_q",
      "home_faq_4_a",
      "home_faq_5_q",
      "home_faq_5_a",
      "home_closing_heading",
    ];
    expect(keysWordCount(homeKeys)).toBeLessThanOrEqual(260);

    window.history.pushState({}, "", "/");
    const { container } = render(
      <LanguageProvider>
        <HomePage />
      </LanguageProvider>,
    );
    const main = container.querySelector("main");
    expect(main).not.toBeNull();
    // The state map section is hidden on phones, so it is not part of the phone reading budget.
    const mainClone = main?.cloneNode(true) as HTMLElement | undefined;
    mainClone?.querySelector('[data-testid="home-state-map"]')?.remove();
    const domWords = countWords(mainClone?.textContent ?? "");
    expect(domWords).toBeLessThanOrEqual(450);
  });

  it("keeps each step of /check at or under 30 words from the string file", () => {
    // Step 1: progress indicator ("1 of 4") + heading + sub-line + search label/placeholder
    const step1Words =
      1 +
      keysWordCount([
        "check_step_of_4",
        "check_s1_heading",
        "check_s1_sub",
        "check_s1_search",
        "check_s1_placeholder",
      ]);
    expect(step1Words).toBeLessThanOrEqual(30);

    // Step 2: Have you signed it? (one-tap)
    const step2SignedWords =
      1 +
      keysWordCount([
        "check_step_of_4",
        "check_q_signed_heading",
        "check_q_signed_no",
        "check_q_signed_yes",
        "check_back",
      ]);
    expect(step2SignedWords).toBeLessThanOrEqual(30);

    // Step 3: Who are you? (one-tap)
    const step3RoleWords =
      1 +
      keysWordCount([
        "check_step_of_4",
        "check_q_role_heading",
        "check_q_role_renter",
        "check_q_role_landlord",
        "check_back",
      ]);
    expect(step3RoleWords).toBeLessThanOrEqual(30);

    // Step 4: Upload your lease
    const step4UploadWords =
      1 +
      keysWordCount([
        "check_step_of_4",
        "check_s2_heading",
        "filedrop_prompt",
        "check_s2_hint",
        "home_quiet",
        "check_back",
        "check_submit",
      ]);
    expect(step4UploadWords).toBeLessThanOrEqual(30);

    // Also verify rendered DOM for Steps 2, 3, and 4 stays <= 30 words (using an audited state fixture)
    _setCoverageForTest(fakeCoverageFixture as never);
    _setAuditedRuleFilesForTest({ WY: fakeWyFixture as never });

    for (const s of [2, 3, 4] as const) {
      window.history.pushState({}, "", `/check?step=${s}&state=WY`);
      const stepRender = render(
        <LanguageProvider>
          <CheckPage />
        </LanguageProvider>,
      );
      const stepMain = stepRender.container.querySelector("main");
      expect(countWords(stepMain?.textContent ?? "")).toBeLessThanOrEqual(30);
      stepRender.unmount();
    }
  });
});
