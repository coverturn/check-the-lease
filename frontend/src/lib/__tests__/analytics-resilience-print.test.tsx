import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import axe from "axe-core";
import App from "@/App";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { FileDrop } from "@/components/ds/FileDrop";
import ResultsPage from "@/pages/results";
import NotFoundPage from "@/pages/not-found";
import {
  _setAnalyticsTransportForTest,
  setConsentStatus,
  track,
  type AnalyticsEvent,
  type SafePropertyValue,
} from "@/lib/analytics";
import {
  SESSION_KEYS,
  saveScanToSession,
  _clearMemoryReportsForTest,
  type ScanIntake,
  type ScanResult,
} from "@/lib/api";
import { buildMockScanResult } from "@/lib/mock-scan";
import { _setCoverageForTest } from "@/lib/coverage";
import { _setShowUnconfirmedForTest } from "@/lib/rule-loader";
import { _setAuditedRuleFilesForTest } from "@/lib/states";
import fakeCoverageFixture from "@/test/fixtures/audited/coverage.json";
import fakeWyFixture from "@/test/fixtures/audited/WY.json";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

async function expectZeroAxe(container: HTMLElement, label: string) {
  const results = await axe.run(container);
  const violations = results.violations.map((v) => `${v.id}: ${v.help}`);
  expect(violations, `axe violations on ${label}`).toEqual([]);
}

describe("analytics privacy & consent, resilience (ErrorBoundary, slow report, ID-only refresh), and print/share", () => {
  afterEach(() => {
    cleanup();
    _setAnalyticsTransportForTest(null);
    window.localStorage.clear();
    window.sessionStorage.clear();
    _clearMemoryReportsForTest();
    _setCoverageForTest(null);
    _setAuditedRuleFilesForTest(null);
    _setShowUnconfirmedForTest(null);
    window.history.pushState({}, "", "/");
  });

  it("blocks every analytics event before consent and never leaks a planted lease marker string across all 7 events", async () => {
    const captured: Array<{ event: AnalyticsEvent; props: Record<string, SafePropertyValue> }> = [];
    _setAnalyticsTransportForTest({
      capture: (event, props) => {
        captured.push({ event, props });
      },
    });

    const MARKER = "MARKER_SECRET_LEASE_991827";

    // 1. Before consent ("unset") and after rejection ("rejected"): ZERO events fire
    window.localStorage.removeItem("ctl-analytics-consent");
    expect(track("page_view", { page: "/", language: "en" })).toBe(false);
    expect(track("upload_started", { state: "CA", language: "en" })).toBe(false);
    expect(track("upload_failed", { reason_code: "invalid_type", language: "en" })).toBe(false);
    expect(track("report_shown", { state: "CA", language: "en" })).toBe(false);
    expect(track("tab_opened", { tab: "missing", language: "en" })).toBe(false);
    expect(track("copy_message_used", { state: "CA", language: "en" })).toBe(false);
    expect(track("language_switched", { language: "es", from_language: "en" })).toBe(false);
    expect(captured).toEqual([]);

    setConsentStatus("rejected");
    expect(track("page_view", { page: "/", language: "en" })).toBe(false);
    expect(captured).toEqual([]);

    // 2. Accept consent and drive all 7 events with the planted marker everywhere
    setConsentStatus("accepted");
    window.localStorage.setItem("ctl-lang", "en");

    // 2a. page_view + language_switched via App
    window.history.pushState({}, "", "/");
    const appView = render(<App />);
    await waitFor(() => {
      expect(captured.some((e) => e.event === "page_view")).toBe(true);
    });
    const langBtns = screen.getAllByRole("button", { name: /switch language to spanish/i });
    fireEvent.click(langBtns[0]);
    expect(
      captured.some(
        (e) =>
          e.event === "language_switched" &&
          e.props.language === "es" &&
          e.props.from_language === "en",
      ),
    ).toBe(true);
    appView.unmount();

    // 2b. upload_failed (with reason_code) and upload_started via FileDrop with planted marker in filename & body
    window.localStorage.setItem("ctl-lang", "en");
    const onFileChange = vi.fn();
    const dropView = render(
      <LanguageProvider>
        <FileDrop file={null} onFileChange={onFileChange} />
      </LanguageProvider>,
    );
    const input = dropView.container.querySelector('input[type="file"]') as HTMLInputElement;
    const badFile = new File([`body ${MARKER}`], `${MARKER}.exe`, {
      type: "application/octet-stream",
    });
    fireEvent.change(input, { target: { files: [badFile] } });
    expect(
      captured.some(
        (e) => e.event === "upload_failed" && e.props.reason_code === "invalid_type",
      ),
    ).toBe(true);

    // Attempt to sneak marker into track() properties directly too (must be stripped by sanitizer)
    track("upload_started", {
      state: "CA",
      language: "en",
      file_type: "text",
      file_name: `${MARKER}.txt`,
      lease_text: `Tenant agrees to ${MARKER}`,
      reason_code: MARKER,
      page: `/check/${MARKER}`,
    });
    dropView.unmount();

    // 2c. report_shown, tab_opened, copy_message_used with marker inside scan result and landlord message
    const intake: ScanIntake = {
      state: "CA",
      stage: "before",
      perspective: "renter",
      isParent: false,
      receivesHousingAid: false,
      isStudent: false,
      reviewingForSomeoneElse: false,
      language: "en",
    };
    const fakeResult: ScanResult = {
      ...buildMockScanResult(intake, "scan-CA-en-marker01"),
      summary: `Summary containing ${MARKER}`,
      lease_excerpt: `Lease body ${MARKER}`,
    };
    fakeResult.potential_issues[0] = {
      ...fakeResult.potential_issues[0],
      title: `Issue ${MARKER}`,
      original_quote: `Quote ${MARKER}`,
      explanation: `Explanation ${MARKER}`,
    };
    saveScanToSession(intake, fakeResult);

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    window.history.pushState({}, "", `/results/${fakeResult.id}`);
    const reportView = render(
      <LanguageProvider>
        <ResultsPage id={fakeResult.id} />
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(captured.some((e) => e.event === "report_shown")).toBe(true);
    });

    // tab_opened analytics sanitizer check (report tabs removed in flat layout, event still allow-listed)
    track("tab_opened", { tab: "missing", state: "CA", language: "en", note: MARKER });
    expect(captured.some((e) => e.event === "tab_opened" && e.props.tab === "missing")).toBe(true);

    // Edit landlord message to contain marker, then copy -> fires copy_message_used without leaking marker
    const textarea = document.getElementById("landlord-message-draft") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: `Hi landlord, please check ${MARKER}.` } });
    fireEvent.click(screen.getByRole("button", { name: /copy message/i }));
    await waitFor(() => {
      expect(captured.some((e) => e.event === "copy_message_used")).toBe(true);
    });
    reportView.unmount();

    // Verify ALL 7 required events fired and ZERO payloads contain the marker string
    const firedNames = new Set(captured.map((c) => c.event));
    for (const required of [
      "page_view",
      "language_switched",
      "upload_started",
      "upload_failed",
      "report_shown",
      "tab_opened",
      "copy_message_used",
    ] as const) {
      expect(firedNames.has(required), `missing analytics event: ${required}`).toBe(true);
    }

    const serialized = JSON.stringify(captured);
    expect(serialized).not.toContain(MARKER);
    expect(serialized).not.toContain(".exe");
    expect(serialized).not.toContain(".txt");
    expect(serialized).not.toContain("Lease body");
    expect(serialized).not.toContain("Hi landlord");
  });

  it("renders ErrorBoundary with friendly message + retry, NotFound, and slow report state cleanly (EN & ES, axe = 0)", async () => {
    const consoleErr = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const lang of ["en", "es"] as const) {
        window.localStorage.setItem("ctl-lang", lang);

        let shouldThrow = true;
        function FlakyChild() {
          if (shouldThrow) throw new Error("Simulated render crash");
          return <main><h1>Recovered cleanly</h1></main>;
        }

        const errView = render(
          <LanguageProvider>
            <ErrorBoundary>
              <FlakyChild />
            </ErrorBoundary>
          </LanguageProvider>,
        );
        expect(screen.getByRole("alert")).toBeInTheDocument();
        await expectZeroAxe(errView.container, `ErrorBoundary (${lang})`);

        shouldThrow = false;
        const retryBtn = screen.getByRole("button", {
          name: lang === "en" ? /try again/i : /intentar de nuevo/i,
        });
        fireEvent.click(retryBtn);
        expect(screen.getByText("Recovered cleanly")).toBeInTheDocument();
        errView.unmount();

        // NotFound page
        const nfView = render(
          <LanguageProvider>
            <NotFoundPage />
          </LanguageProvider>,
        );
        expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
        await expectZeroAxe(nfView.container, `NotFound (${lang})`);
        nfView.unmount();

        // Slow-network report state
        window.history.pushState({}, "", "/results/demo?view=slow");
        const slowView = render(
          <LanguageProvider>
            <ResultsPage id="demo" />
          </LanguageProvider>,
        );
        expect(screen.getByTestId("report-slow-state")).toBeInTheDocument();
        await expectZeroAxe(slowView.container, `Slow report (${lang})`);
        slowView.unmount();
      }
    } finally {
      consoleErr.mockRestore();
    }
  });

  it("keeps the report across a tab refresh using ONLY a report ID in sessionStorage (zero lease text stored)", () => {
    const SECRET_LEASE_TEXT = "SECRET_LEASE_CLAUSE_NEVER_STORE_883322";
    const intake: ScanIntake = {
      state: "CA",
      stage: "before",
      perspective: "renter",
      isParent: false,
      receivesHousingAid: false,
      isStudent: false,
      reviewingForSomeoneElse: false,
      language: "en",
    };
    const scanId = "scan-CA-en-refresh01";
    const result: ScanResult = {
      ...buildMockScanResult(intake, scanId),
      lease_excerpt: SECRET_LEASE_TEXT,
    };
    result.potential_issues[0] = {
      ...result.potential_issues[0],
      original_quote: SECRET_LEASE_TEXT,
    };

    saveScanToSession(intake, result);

    // Inspect EVERY key/value in sessionStorage & localStorage: only report ID, zero lease text
    const sessionDump: Record<string, string | null> = {};
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i)!;
      sessionDump[k] = window.sessionStorage.getItem(k);
    }
    expect(Object.keys(sessionDump)).toEqual([SESSION_KEYS.reportId]);
    expect(sessionDump[SESSION_KEYS.reportId]).toBe(scanId);
    expect(JSON.stringify(sessionDump)).not.toContain(SECRET_LEASE_TEXT);
    expect(JSON.stringify(window.localStorage)).not.toContain(SECRET_LEASE_TEXT);

    // Simulate a full browser tab refresh (wipes in-memory map, keeps sessionStorage report ID only)
    _clearMemoryReportsForTest();

    window.localStorage.setItem("ctl-lang", "en");
    window.history.pushState({}, "", `/results/${scanId}`);
    const view = render(
      <LanguageProvider>
        <ResultsPage id={scanId} />
      </LanguageProvider>,
    );

    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/we found/i);
    expect(screen.getByTestId("report-print-meta").textContent).toContain("California");
    view.unmount();
  });

  it("includes place name and checked date in both print header and copied landlord message, with zero mock leakage for audited places", () => {
    _setCoverageForTest(fakeCoverageFixture as never);
    _setAuditedRuleFilesForTest({ WY: fakeWyFixture as never });
    _setShowUnconfirmedForTest(false);

    for (const lang of ["en", "es"] as const) {
      window.localStorage.setItem("ctl-lang", lang);
      const intake: ScanIntake = {
        state: "WY",
        stage: "before",
        perspective: "renter",
        isParent: false,
        receivesHousingAid: false,
        isStudent: false,
        reviewingForSomeoneElse: false,
        language: lang,
      };
      const wyResult = buildMockScanResult(intake, `scan-WY-${lang}-aud01`);
      saveScanToSession(intake, wyResult);

      window.history.pushState({}, "", `/results/${wyResult.id}`);
      const view = render(
        <LanguageProvider>
          <ResultsPage id={wyResult.id} />
        </LanguageProvider>,
      );

      const expectedDate = lang === "en" ? "December 1, 2026" : "1 de diciembre de 2026";
      const printMeta = screen.getByTestId("report-print-meta").textContent ?? "";
      expect(printMeta).toContain("Wyoming");
      expect(printMeta).toContain(expectedDate);

      const draft = (document.getElementById("landlord-message-draft") as HTMLTextAreaElement).value;
      expect(draft).toContain("Wyoming");
      expect(draft).toContain(expectedDate);

      // Zero mock California leakage in the report body when real audited place data is present
      const mainText = screen.getByRole("main").textContent ?? "";
      expect(mainText).not.toContain("California");
      expect(mainText).not.toContain("Cal. Civ. Code");
      expect(mainText).not.toContain("Sample report");
      expect(draft).not.toContain("California");
      expect(draft).not.toContain("Cal. Civ. Code");

      view.unmount();
    }
  });
});
