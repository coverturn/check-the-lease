import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import {
  _setCoverageForTest,
  getCoverage,
  getCoverageSummary,
  getPlaceCoverage,
  getPlaceCoverageStatus,
} from "@/lib/coverage";
import { _setShowUnconfirmedForTest } from "@/lib/rule-loader";
import { _setAuditedRuleFilesForTest, getAllStates } from "@/lib/states";
import { buildMockScanResult } from "@/lib/mock-scan";
import StatesPage from "@/pages/states";
import StateDetailPage from "@/pages/state-detail";
import ResultsPage from "@/pages/results";
import rawMockCoverage from "@/data/coverage.json";
import rawStateVerification from "@/data/state-verification.json";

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

describe("guard: mock coverage and legacy fallback must never claim any confirmed rule", () => {
  afterEach(() => {
    cleanup();
    _setCoverageForTest(null);
    _setAuditedRuleFilesForTest(null);
    _setShowUnconfirmedForTest(null);
    window.localStorage.setItem("ctl-lang", "en");
    window.history.pushState({}, "", "/");
  });

  it("keeps mock coverage.json, legacy fallback states, and mock scans at zero confirmed rules", () => {
    // 1. Raw mock coverage.json must report 0 confirmed places, 0 confirmed rules, and null last_checked everywhere
    expect(rawMockCoverage.places_with_confirmed).toBe(0);
    expect(rawMockCoverage.confirmed_rules).toBe(0);
    for (const [code, entry] of Object.entries(rawMockCoverage.places)) {
      expect(entry.confirmed, `mock coverage.json ${code} must have confirmed=0`).toBe(0);
      expect(entry.last_checked, `mock coverage.json ${code} must have last_checked=null`).toBeNull();
    }

    // 2. Legacy state-verification.json must be empty and prerender.mjs must not read it
    expect(Object.keys(rawStateVerification)).toEqual([]);
    const prerenderSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "scripts/prerender.mjs"), "utf8");
    expect(prerenderSrc).not.toContain("state-verification.json");

    // 3. When frontend/data/audited has no JSON exports, runtime coverage and all 56 fallback places claim 0 confirmed
    const auditedDir = path.join(FRONTEND_ROOT, "data/audited");
    const auditedJsons = fs.existsSync(auditedDir)
      ? fs.readdirSync(auditedDir).filter((f) => f.endsWith(".json"))
      : [];
    expect(auditedJsons).toEqual([]);

    const summary = getCoverageSummary();
    expect(summary.placesWithConfirmed).toBe(0);
    expect(summary.confirmedRules).toBe(0);

    const coverage = getCoverage();
    for (const code of Object.keys(coverage.places)) {
      expect(getPlaceCoverage(code).confirmed).toBe(0);
      expect(getPlaceCoverage(code).last_checked).toBeNull();
      expect(getPlaceCoverageStatus(code)).toBe("being_checked");
    }

    const allStates = getAllStates();
    expect(allStates).toHaveLength(56);
    for (const st of allStates) {
      expect(st.hasAuditedFile, `${st.code} should not claim hasAuditedFile`).toBe(false);
      expect(st.lawCheck, `${st.code} fallback must have lawCheck=null`).toBeNull();
      expect(st.lastChecked, `${st.code} fallback must have lastChecked=null`).toBeNull();
      for (const rule of st.allRights) {
        expect(rule.status, `${st.code} ${rule.id} must not be confirmed`).not.toBe("confirmed");
        expect(rule.checked, `${st.code} ${rule.id} must have checked=false`).toBe(false);
        expect(rule.lastChecked, `${st.code} ${rule.id} must not carry a checked date`).toBeUndefined();
        expect(rule.fromAuditedFile).toBe(false);
      }
    }

    // 4. Mock scans for fallback places must never claim verified/corrected rules
    for (const state of ["CA", "TX"] as const) {
      const mockRes = buildMockScanResult({
        state,
        stage: "before",
        perspective: "renter",
        isParent: false,
        receivesHousingAid: false,
        isStudent: false,
        reviewingForSomeoneElse: false,
        language: "en",
      });
      for (const issue of mockRes.potential_issues) {
        expect(issue.verification_status, `mock ${state} ${issue.id}`).toBe("unverified");
      }
      for (const [rid, status] of Object.entries(mockRes.rule_verifications ?? {})) {
        expect(status, `mock ${state} rule_verifications[${rid}]`).toBe("unverified");
      }
    }
  });

  it("renders /states, /states/ca, and /results/demo with zero Confirmed badges and zero legacy 30 Nov dates", () => {
    // /states in EN and ES: 0 confirmed count line, every place card says Being checked / En revisión
    window.history.pushState({}, "", "/states");
    let view = renderWithLang("en", <StatesPage />);
    expect(screen.getByTestId("states-coverage-lead")).toHaveTextContent(
      "We are still checking rules. Free legal help is below.",
    );
    const gridEn = screen.getByTestId("states-grid");
    expect(gridEn.querySelectorAll('[data-coverage-status="confirmed"]')).toHaveLength(0);
    expect(gridEn.querySelectorAll('[data-coverage-status="being_checked"]')).toHaveLength(56);
    expect(gridEn.querySelector('a[href="/states/ca"]')).not.toHaveTextContent("Being checked");
    view.unmount();

    view = renderWithLang("es", <StatesPage />);
    expect(screen.getByTestId("states-coverage-lead")).toHaveTextContent(
      "Todavía estamos revisando las reglas. La ayuda legal gratis está abajo.",
    );
    const gridEs = screen.getByTestId("states-grid");
    expect(gridEs.querySelectorAll('[data-coverage-status="confirmed"]')).toHaveLength(0);
    expect(gridEs.querySelectorAll('[data-coverage-status="being_checked"]')).toHaveLength(56);
    expect(gridEs.querySelector('a[href="/states/ca"]')).not.toHaveTextContent("En revisión");
    view.unmount();

    // /states/ca in EN & ES with SHOW_UNCONFIRMED=true and SHOW_UNCONFIRMED=false: zero Confirmed badges or Nov 30 dates
    for (const showUnconfirmed of [true, false]) {
      _setShowUnconfirmedForTest(showUnconfirmed);
      for (const lang of ["en", "es"] as const) {
        window.history.pushState({}, "", "/states/ca");
        const stView = renderWithLang(lang, <StateDetailPage />);
        const mainText = screen.getByRole("main").textContent ?? "";
        expect(mainText).not.toMatch(/November 30|30 de noviembre/i);
        expect(screen.queryAllByTestId("rule-last-checked")).toHaveLength(0);
        const badges = screen.queryAllByTestId("rule-check-status");
        for (const badge of badges) {
          expect(badge.textContent?.trim()).not.toMatch(/^✓?\s*(Confirmed|Confirmada)$/i);
        }
        stView.unmount();
      }
    }

    // /results/demo must not claim "Rule confirmed." on mock California findings
    _setShowUnconfirmedForTest(null);
    window.history.pushState({}, "", "/results/demo");
    const resView = renderWithLang("en", <ResultsPage id="demo" />);
    const resMain = screen.getByRole("main").textContent ?? "";
    expect(resMain).not.toContain("Rule confirmed.");
    expect(resMain).not.toMatch(/November 30/i);
    resView.unmount();
  });
});
