import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import axe from "axe-core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { _setCoverageForTest, getCoverageSummary, getPlaceCoverageStatus } from "@/lib/coverage";
import { _setShowUnconfirmedForTest } from "@/lib/rule-loader";
import { _setAuditedRuleFilesForTest } from "@/lib/states";
import { saveScanToSession, type ScanIntake, type ScanResult } from "@/lib/api";
import StateDetailPage from "@/pages/state-detail";
import ResultsPage from "@/pages/results";
import fakeCoverageFixture from "@/test/fixtures/audited/coverage.json";
import fakeWyFixture from "@/test/fixtures/audited/WY.json";
// @ts-expect-error ESM script module imported directly for build-time validator tests
import {
  DEFAULT_AUDITED_DIR,
  validateAuditedDirectory,
  validateCoverageJson,
  validatePlaceRulesJson,
} from "../../../scripts/validate-audited.mjs";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

const FIXTURE_DIR = path.resolve(__dirname, "../../test/fixtures/audited");

function renderWithLang(lang: "en" | "es", ui: React.ReactElement) {
  window.localStorage.setItem("ctl-lang", lang);
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

async function expectZeroAxe(container: HTMLElement, label: string) {
  const results = await axe.run(container);
  const violations = results.violations.map((v) => `${v.id}: ${v.help}`);
  expect(violations, `axe violations on ${label}`).toEqual([]);
}

describe("audited data drop folder, schema validator, approval_stage, review_by, and report wiring", () => {
  afterEach(() => {
    _setCoverageForTest(null);
    _setAuditedRuleFilesForTest(null);
    _setShowUnconfirmedForTest(null);
    window.localStorage.setItem("ctl-lang", "en");
    window.sessionStorage.clear();
  });

  it("keeps the real frontend/data/audited drop folder empty of JSON files and validates fixtures strictly", () => {
    const realJsonFiles = fs
      .readdirSync(DEFAULT_AUDITED_DIR)
      .filter((f) => f.endsWith(".json"));
    expect(realJsonFiles).toEqual([]);

    // Empty drop folder passes cleanly
    const emptyRes = validateAuditedDirectory(DEFAULT_AUDITED_DIR);
    expect(emptyRes.ok).toBe(true);
    expect(emptyRes.checkedFiles).toEqual([]);

    // Valid fake test fixtures pass both file validators and directory validator
    const fixtureRes = validateAuditedDirectory(FIXTURE_DIR);
    expect(fixtureRes.errors).toEqual([]);
    expect(fixtureRes.ok).toBe(true);
    expect(fixtureRes.checkedFiles).toEqual(["WY.json", "coverage.json"]);

    // Rejects invalid coverage.json (missing required fields, bad source, unknown key)
    const badCoverage = validateCoverageJson({ pack_id: "x", source: "bad", extra: true });
    expect(badCoverage.length).toBeGreaterThan(0);

    // Rejects invalid place file (bad approval_stage, bad review_by date, filename mismatch, extra key)
    const badPlace = validatePlaceRulesJson(
      {
        ...fakeWyFixture,
        extra_field: 123,
        rules: [
          {
            ...fakeWyFixture.rules[0],
            approval_stage: "draft",
            review_by: "2027-99-99",
            source_url: "javascript:alert(1)",
            quotes: [{ file: "x.txt", quote: "" }],
          },
        ],
      },
      "TX.json",
    );
    expect(badPlace.some((e: string) => e.includes("Unknown property"))).toBe(true);
    expect(badPlace.some((e: string) => e.includes("does not match"))).toBe(true);
    expect(badPlace.some((e: string) => e.includes("approval_stage"))).toBe(true);
    expect(badPlace.some((e: string) => e.includes("review_by"))).toBe(true);
    expect(badPlace.some((e: string) => e.includes("source_url"))).toBe(true);
    expect(badPlace.some((e: string) => e.includes("quote must be a non-empty string"))).toBe(true);

    // Engine export shapes: review_due on coverage, and a retired rule with no text, are valid.
    expect(validateCoverageJson({ ...fakeCoverageFixture, review_due: [] })).toEqual([]);
    const retiredNoText = validatePlaceRulesJson(
      {
        ...fakeWyFixture,
        rules: [{ ...fakeWyFixture.rules[0], status: "retired", full: null, quotes: [] }],
      },
      "WY.json",
    );
    expect(retiredNoText.filter((e: string) => e.includes(".full"))).toEqual([]);
    // An active rule with no text is still refused.
    const activeNoText = validatePlaceRulesJson(
      { ...fakeWyFixture, rules: [{ ...fakeWyFixture.rules[0], full: null }] },
      "WY.json",
    );
    expect(activeNoText.some((e: string) => e.includes(".full must be a non-empty string"))).toBe(true);

    // Directory validator fails when a broken JSON file is dropped into a temp dir
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ctl-audited-bad-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "WY.json"), JSON.stringify({ broken: true }), "utf8");
      const failRes = validateAuditedDirectory(tmpDir);
      expect(failRes.ok).toBe(false);
      expect(failRes.errors.length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("loads v2-all-states array-shaped coverage.json cleanly", () => {
    _setCoverageForTest(fakeCoverageFixture);
    const summary = getCoverageSummary();
    expect(summary.placesWithConfirmed).toBe(1);
    expect(summary.confirmedRules).toBe(2);
    expect(getPlaceCoverageStatus("WY")).toBe("confirmed");
    expect(getPlaceCoverageStatus("TX")).toBe("being_checked");
  });

  it("renders audited place page with final tick, provisional label without tick, review_by date, quotes, official link, and hides retired rules in EN and ES", async () => {
    _setCoverageForTest(fakeCoverageFixture);
    _setAuditedRuleFilesForTest({ WY: fakeWyFixture });
    _setShowUnconfirmedForTest(true);

    // --- English ---
    window.history.pushState({}, "", "/states/wy");
    const enView = renderWithLang("en", <StateDetailPage />);

    // Retired rule is never shown
    expect(screen.queryByText(/Fake retired placeholder rule/i)).not.toBeInTheDocument();

    // Only the 2 active rules render
    const badgesEn = screen.getAllByTestId("rule-check-status");
    expect(badgesEn).toHaveLength(2);
    // Final rule gets tick + Confirmed; provisional rule gets NO tick + Provisional
    expect(badgesEn[0]).toHaveTextContent("✓Confirmed");
    expect(badgesEn[1]).toHaveTextContent("Provisional");
    expect(badgesEn[1].textContent).not.toContain("✓");

    // Provisional plain label is visible
    expect(screen.getByTestId("rule-provisional-note")).toHaveTextContent(
      "Checked against the official law text. Final review pending.",
    );

    // Review date shows quiet "This rule changes on <date>." and never prints review_reason prose
    expect(screen.getByTestId("rule-review-date")).toHaveTextContent(
      "This rule changes on July 1, 2027.",
    );
    expect(enView.container.textContent).not.toContain("synthetic test reason");

    // Last checked date shown on both confirmed rules
    const datesEn = screen.getAllByTestId("rule-last-checked");
    expect(datesEn[0]).toHaveTextContent("Last checked December 1, 2026");
    expect(datesEn[1]).toHaveTextContent("Last checked November 29, 2026");

    // One tap reveals full rule, verbatim quote inside <blockquote>, and official link
    const seeLawEn = screen.getAllByRole("button", { name: /^See the law$/i });
    fireEvent.click(seeLawEn[0]);
    expect(enView.container.textContent).toContain("Fake final rule full wording sentence two.");
    const quoteEl = enView.container.querySelector("blockquote");
    expect(quoteEl?.textContent).toContain("Exact fake statutory quote one for fixture test.");
    expect(screen.getByRole("link", { name: /read the official page/i })).toHaveAttribute(
      "href",
      "https://example.gov/wy/fake-1",
    );

    await expectZeroAxe(enView.container, "Audited place WY (EN)");
    enView.unmount();

    // --- Spanish ---
    window.history.pushState({}, "", "/states/wy");
    const esView = renderWithLang("es", <StateDetailPage />);

    expect(screen.queryByText(/Regla retirada de prueba/i)).not.toBeInTheDocument();
    const badgesEs = screen.getAllByTestId("rule-check-status");
    expect(badgesEs).toHaveLength(2);
    expect(badgesEs[0]).toHaveTextContent("✓Confirmada");
    expect(badgesEs[1]).toHaveTextContent("En revisión final");
    expect(badgesEs[1].textContent).not.toContain("✓");

    expect(screen.getByTestId("rule-provisional-note")).toHaveTextContent(
      "Comparada con el texto oficial de la ley. Falta revisión final.",
    );
    expect(screen.getByTestId("rule-review-date")).toHaveTextContent(
      "Esta regla cambia el 1 de julio de 2027.",
    );
    expect(esView.container.textContent).not.toContain("synthetic test reason");

    // Spanish short plain line and Spanish first-sentence fallback from full_es
    expect(esView.container.textContent).toContain("Línea corta de regla final de prueba.");
    expect(esView.container.textContent).toContain("Primera frase de regla provisional de prueba.");

    // Tap "Ver la ley" shows full_es in Spanish, verbatim quote, and official link
    fireEvent.click(screen.getAllByRole("button", { name: /^Ver la ley$/i })[0]);
    expect(esView.container.textContent).toContain("Texto completo dos.");
    expect(esView.container.querySelector("blockquote")?.textContent).toContain(
      "Exact fake statutory quote one for fixture test.",
    );
    expect(screen.getByRole("link", { name: /leer la página oficial/i })).toHaveAttribute(
      "href",
      "https://example.gov/wy/fake-1",
    );

    await expectZeroAxe(esView.container, "Audited place WY (ES)");
    esView.unmount();
  });

  it("renders report findings for audited places using two-level rule components and unaudited places with not-confirmed line + free legal help link in EN and ES", async () => {
    _setCoverageForTest(fakeCoverageFixture);
    _setAuditedRuleFilesForTest({ WY: fakeWyFixture });

    // 1. Report for audited place (WY) with both final + provisional findings
    const wyIntake: ScanIntake = {
      state: "WY",
      stage: "before",
      perspective: "renter",
      isParent: false,
      receivesHousingAid: false,
      isStudent: false,
      reviewingForSomeoneElse: false,
      language: "en",
    };
    const wyResult: ScanResult = {
      id: "test-wy",
      state: "WY",
      mode: "mock",
      summary: "Summary.",
      confidence: "high",
      escalated: false,
      rule_ids: ["fake.WY.001", "fake.WY.002"],
      rule_verifications: { "fake.WY.001": "verified", "fake.WY.002": "verified" },
      scan_warnings: [],
      key_terms: [],
      potential_issues: [
        {
          id: "wy-1",
          severity: "high",
          confidence: "high",
          escalated: false,
          rule_ids: ["fake.WY.001"],
          verification_status: "verified",
          title: "Fake WY final finding.",
          explanation: "Fake short explanation.",
          citation: "Fake Wyo. Stat. § 1-101",
          original_quote: "Fake lease quote one.",
        },
        {
          id: "wy-2",
          severity: "medium",
          confidence: "medium",
          escalated: false,
          rule_ids: ["fake.WY.002"],
          verification_status: "verified",
          title: "Fake WY provisional finding.",
          explanation: "Fake provisional explanation.",
          citation: "Fake Wyo. Stat. § 1-202",
          original_quote: "Fake lease quote two.",
        },
      ],
      missing_protections: { renter: [], landlord: [] },
      questions: [],
      stats: { potential_issues: 2, missing_protections: 0, questions: 0 },
    };

    saveScanToSession(wyIntake, wyResult);
    window.history.pushState({}, "", "/results/test-wy");
    const wyEnView = renderWithLang("en", <ResultsPage />);

    // First card shows review_by date; second card shows provisional note
    expect(screen.getByTestId("flag-review-date")).toHaveTextContent(
      "This rule changes on July 1, 2027.",
    );
    expect(wyEnView.container.textContent).toContain(
      "Checked against the official law text. Final review pending.",
    );

    // One tap on citation chip opens full rule, quote, official link, Last checked
    fireEvent.click(screen.getByRole("button", { name: /Fake Wyo\. Stat\. § 1-101/i }));
    expect(wyEnView.container.textContent).toContain("Exact fake statutory quote one for fixture test.");
    expect(screen.getByRole("link", { name: /read the official page/i })).toHaveAttribute(
      "href",
      "https://example.gov/wy/fake-1",
    );

    await expectZeroAxe(wyEnView.container, "Audited report WY (EN)");
    wyEnView.unmount();

    // 2. Report for place with NO audited data (TX) in EN and ES
    const txIntake: ScanIntake = { ...wyIntake, state: "TX" };
    const txResult: ScanResult = {
      ...wyResult,
      id: "test-tx",
      state: "TX",
      rule_ids: ["us-lease.TX.001"],
      rule_verifications: { "us-lease.TX.001": "unverified" },
      potential_issues: [
        {
          id: "tx-1",
          severity: "high",
          confidence: "low",
          escalated: true,
          rule_ids: ["us-lease.TX.001"],
          verification_status: "unverified",
          title: "Fake TX unaudited finding.",
          explanation: "Fake explanation.",
          original_quote: "Fake lease quote TX.",
        },
      ],
      stats: { potential_issues: 1, missing_protections: 0, questions: 0 },
    };

    saveScanToSession(txIntake, txResult);
    window.history.pushState({}, "", "/results/test-tx");
    const txEnView = renderWithLang("en", <ResultsPage />);
    // Not-confirmed warning appears once at page level (not per card) with free legal help link inside
    expect(screen.getByTestId("report-unconfirmed-banner")).toHaveTextContent(
      "We have not finished checking Texas's rules. Use this report to ask questions, not to make decisions.",
    );
    expect(screen.queryByTestId("flag-verification-line")).not.toBeInTheDocument();
    const txHelpEnLinks = screen.getAllByRole("link", { name: /find free legal help/i });
    expect(txHelpEnLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of txHelpEnLinks) {
      expect(link).toHaveAttribute("href", "/states/tx#legalaid-heading");
    }
    await expectZeroAxe(txEnView.container, "Unaudited report TX (EN)");
    txEnView.unmount();

    const txEsView = renderWithLang("es", <ResultsPage />);
    expect(screen.getByTestId("report-unconfirmed-banner")).toHaveTextContent(
      "Todavía no terminamos de revisar las reglas de Texas. Usa este reporte para hacer preguntas, no para tomar decisiones.",
    );
    const txHelpEsLinks = screen.getAllByRole("link", { name: /buscar ayuda legal gratis/i });
    expect(txHelpEsLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of txHelpEsLinks) {
      expect(link).toHaveAttribute("href", "/states/tx#legalaid-heading");
    }
    await expectZeroAxe(txEsView.container, "Unaudited report TX (ES)");
    txEsView.unmount();
  });
});
