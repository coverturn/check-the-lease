import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { LanguageProvider } from "@/contexts/LanguageContext";
import {
  _setShowUnconfirmedForTest,
  extractFirstSentence,
  formatRuleDate,
  getRuleShortDisplay,
  isSafeSourceUrl,
  isShowUnconfirmedEnabled,
  normalizeAuditedFile,
  type AuditedStateRulesFile,
} from "@/lib/rule-loader";
import {
  _setAuditedRuleFilesForTest,
  findRuleById,
  getStateByCode,
} from "@/lib/states";
import { FlagCard } from "@/components/ds/FlagCard";
import StateDetailPage from "@/pages/state-detail";

function simpleFkGrade(text: string): number {
  const sentences = text.split(/[.!?]+/).filter((s) => /[A-Za-z]/.test(s)).length || 1;
  const words = text.match(/[A-Za-z]+/g) ?? [];
  const syllables = words.reduce((sum, w) => {
    const clean = w.toLowerCase().replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
    return sum + Math.max(1, (clean.match(/[aeiouy]{1,2}/g) ?? []).length);
  }, 0);
  return 0.39 * (words.length / sentences) + 11.8 * (syllables / Math.max(1, words.length)) - 15.59;
}

const FAKE_AUDITED_FILE: AuditedStateRulesFile = {
  state: "TX",
  last_checked: "2026-12-01",
  rules: [
    {
      id: "sample.TX.001",
      plain: {
        en: "A deposit must come back within 30 days.",
        es: "Tu depósito debe volver en 30 días.",
      },
      full: "Under Sample Code § 100.1, the landlord must return the deposit within 30 days after the renter leaves. The landlord must send a written list if any money is kept.",
      citation: "Sample Code § 100.1",
      quotes: [
        {
          section: "§ 100.1(a)",
          text: "The deposit shall be returned within 30 days after surrender of the unit.",
        },
        {
          section: "§ 100.1(b)",
          text: "A written list of costs must go with any amount kept.",
        },
      ],
      source_url: "https://example.gov/sample-code/100-1",
      last_checked: "2026-12-01",
      status: "confirmed",
    },
    {
      id: "sample.TX.002",
      plain: null,
      full: "A landlord must give 24 hours of notice before entry under Sample Code § 200.2. Emergency entry does not need advance notice.",
      citation: "Sample Code § 200.2",
      quotes: [
        {
          section: "§ 200.2(a)",
          text: "Notice of 24 hours is required before non-emergency entry.",
        },
      ],
      source_url: "https://example.gov/sample-code/200-2",
      last_checked: "2026-11-28",
      status: "confirmed",
    },
    {
      id: "sample.TX.003",
      plain: {
        en: "Draft rule not checked yet.",
      },
      full: "Draft rule waiting for second audit check. Second sentence with more detail.",
      citation: "Sample Code § 300.3",
      quotes: [],
      source_url: "javascript:alert(1)",
      status: "not confirmed",
    },
    {
      id: "sample.TX.004",
      plain: {
        en: "Old rule that no longer applies.",
      },
      full: "Retired sample rule replaced by a newer law.",
      citation: "Sample Code § 400.4",
      status: "retired",
    },
  ],
};

afterEach(() => {
  _setAuditedRuleFilesForTest(null);
  _setShowUnconfirmedForTest(null);
  window.localStorage.clear();
});

describe("per-place audited rule loader and helpers", () => {
  it("extracts the first sentence cleanly without splitting on abbreviations or decimals", () => {
    expect(
      extractFirstSentence(
        "Under Cal. Civ. Code § 1.5, rent is $1,200.50 per month. Extra fees must be written.",
      ),
    ).toBe("Under Cal. Civ. Code § 1.5, rent is $1,200.50 per month.");
    expect(extractFirstSentence("One short sentence.")).toBe("One short sentence.");
  });

  it("formats ISO dates in US English and Spanish and rejects unsafe URLs", () => {
    expect(formatRuleDate("2026-12-01", "en")).toBe("December 1, 2026");
    expect(formatRuleDate("2026-12-01", "es")).toBe("1 de diciembre de 2026");
    expect(isSafeSourceUrl("https://example.gov/law")).toBe(true);
    expect(isSafeSourceUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeSourceUrl("")).toBe(false);
  });

  it("loads per-place audited JSON files and falls back to legacy data for other places", () => {
    _setAuditedRuleFilesForTest({ TX: FAKE_AUDITED_FILE });
    _setShowUnconfirmedForTest(true);

    const tx = getStateByCode("TX")!;
    const ny = getStateByCode("NY")!;

    expect(tx.hasAuditedFile).toBe(true);
    // Retired rules are kept in allRights for accounting but never shown in visible rights
    expect(tx.allRights).toHaveLength(4);
    expect(tx.rights).toHaveLength(3);
    expect(tx.rights[0].status).toBe("confirmed");
    expect(tx.rights[2].status).toBe("not_confirmed");
    expect(tx.rights[2].sourceUrl).toBeUndefined(); // javascript: URL rejected
    expect(tx.allRights[3].status).toBe("retired");
    expect(tx.rights.some((r) => r.status === "retired")).toBe(false);

    // NY has no audited file, so it falls back to legacy dataset cleanly
    expect(ny.hasAuditedFile).toBe(false);
    expect(ny.rights.length).toBeGreaterThan(0);
  });

  it("accepts a bare rule array as well as a wrapped state file", () => {
    const normalized = normalizeAuditedFile(FAKE_AUDITED_FILE.rules);
    expect(normalized.rules).toHaveLength(4);
    expect(normalized.rules[0].quotes).toHaveLength(2);
    expect(normalized.rules[1].plain).toBeUndefined();
    // No plain line: the whole rule is shown, never a cut-down first sentence.
    expect(getRuleShortDisplay(normalized.rules[1], "en").text).toBe(
      "A landlord must give 24 hours of notice before entry under Sample Code § 200.2. Emergency entry does not need advance notice.",
    );
  });

  it("defaults SHOW_UNCONFIRMED to true and hides unconfirmed and retired rules when false", () => {
    expect(isShowUnconfirmedEnabled()).toBe(true);

    _setAuditedRuleFilesForTest({ TX: FAKE_AUDITED_FILE });
    _setShowUnconfirmedForTest(false);

    const tx = getStateByCode("TX")!;
    expect(tx.rights).toHaveLength(2);
    expect(tx.rights.every((r) => r.status === "confirmed")).toBe(true);
    expect(tx.lawCheck?.checkedCount).toBe(2);
    expect(tx.lawCheck?.date.en).toBe("December 1, 2026");

    // Legacy state with zero confirmed rules hides all unconfirmed rules when SHOW_UNCONFIRMED=false
    const wy = getStateByCode("WY")!;
    expect(wy.rights).toHaveLength(0);
  });
});

describe("two-level rule UI on state page and report card (fake sample data)", () => {
  it("shows short line first (or first sentence of full rule), then opens full rule, quotes with sections, and official link on tap", async () => {
    _setAuditedRuleFilesForTest({ TX: FAKE_AUDITED_FILE });
    _setShowUnconfirmedForTest(true);
    window.history.pushState({}, "", "/states/tx");

    const { container } = render(
      <LanguageProvider>
        <StateDetailPage />
      </LanguageProvider>,
    );

    // Level 1: short plain line for rule 1, the whole rule for rule 2 (no plain line)
    expect(screen.getByText("A deposit must come back within 30 days.")).toBeInTheDocument();
    expect(screen.getByText("A landlord must give 24 hours of notice before entry under Sample Code § 200.2. Emergency entry does not need advance notice.")).toBeInTheDocument();

    // Reading level of the explicit short line stays <= grade 6.0
    expect(simpleFkGrade("A deposit must come back within 30 days.")).toBeLessThanOrEqual(6.0);

    // Level 2 content is hidden before tap
    expect(screen.queryByText(/written list if any money is kept/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /read the official page/i })).not.toBeInTheDocument();

    // Status pills for confirmed and not confirmed render in preview mode; retired rules are never shown
    const statusPills = screen.getAllByTestId("rule-check-status").map((el) => el.textContent);
    expect(statusPills.some((t) => /confirmed/i.test(t ?? ""))).toBe(true);
    expect(statusPills.some((t) => /not confirmed yet/i.test(t ?? ""))).toBe(true);
    expect(statusPills.some((t) => /retired/i.test(t ?? ""))).toBe(false);
    expect(screen.queryByText(/old rule that no longer applies/i)).not.toBeInTheDocument();

    // Tap "See the law" on rule 1 -> reveals full rule, 2 exact quotes with sections, official link, Last checked
    const seeLawButtons = screen.getAllByRole("button", { name: /see the law/i });
    fireEvent.click(seeLawButtons[0]);

    expect(screen.getByText(/written list if any money is kept/i)).toBeInTheDocument();
    expect(screen.getByText("§ 100.1(a)")).toBeInTheDocument();
    expect(screen.getByText(/surrender of the unit/i)).toBeInTheDocument();
    expect(screen.getByText("§ 100.1(b)")).toBeInTheDocument();
    const officialLink = screen.getByRole("link", { name: /read the official page/i });
    expect(officialLink).toHaveAttribute("href", "https://example.gov/sample-code/100-1");
    expect(screen.getByText(/last checked: december 1, 2026/i)).toBeInTheDocument();

    // Axe check with two-level panel open
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations).toEqual([]);
  });

  it("when SHOW_UNCONFIRMED is false, hides unconfirmed/retired rules and shows confirmed count + Last checked", async () => {
    _setAuditedRuleFilesForTest({ TX: FAKE_AUDITED_FILE });
    _setShowUnconfirmedForTest(false);
    window.history.pushState({}, "", "/states/tx");

    const { container } = render(
      <LanguageProvider>
        <StateDetailPage />
      </LanguageProvider>,
    );

    expect(screen.getByTestId("law-check-status")).toHaveTextContent(
      /2 rules confirmed.*last checked: december 1, 2026/i,
    );
    expect(screen.queryByText(/draft rule not checked yet/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/old rule that no longer applies/i)).not.toBeInTheDocument();

    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations).toEqual([]);
  });

  it("renders two-level rule details (short line -> full rule, quotes with section, official link) inside FlagCard", async () => {
    _setAuditedRuleFilesForTest({ TX: FAKE_AUDITED_FILE });
    const rule = findRuleById("sample.TX.001")!;

    const { container } = render(
      <LanguageProvider>
        <FlagCard
          severity="high"
          title="Sample finding title."
          quote="Deposit is kept for 90 days."
          matchedPhrase="90 days"
          rule={rule}
          ruleId={rule.id}
          citation={rule.citation}
          stateCode="TX"
          confidence="high"
          verificationStatus="verified"
          defaultOpen
        />
      </LanguageProvider>,
    );

    // Level 1 inside FlagCard: falls back to the short plain line when no explicit explanation is passed
    expect(screen.getByText("A deposit must come back within 30 days.")).toBeInTheDocument();
    expect(screen.queryByText(/surrender of the unit/i)).not.toBeInTheDocument();

    // One tap on citation chip opens full rule, quotes with sections, official link, Last checked
    fireEvent.click(screen.getByRole("button", { name: /Sample Code § 100\.1/i }));

    expect(screen.getByText(/written list if any money is kept/i)).toBeInTheDocument();
    expect(screen.getByText("§ 100.1(a)")).toBeInTheDocument();
    expect(screen.getByText(/surrender of the unit/i)).toBeInTheDocument();
    const officialLink = screen.getByRole("link", { name: /read the official page/i });
    expect(officialLink).toHaveAttribute("href", "https://example.gov/sample-code/100-1");
    expect(screen.getByText(/last checked: december 1, 2026/i)).toBeInTheDocument();

    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});
