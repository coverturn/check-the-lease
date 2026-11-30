import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ConsentBanner } from "@/components/ds/ConsentBanner";
import {
  CONSENT_STORAGE_KEY,
  getConsentStatus,
  track,
  _resetAnalyticsForTest,
  _setAnalyticsTransportForTest,
} from "@/lib/analytics";

function wrap(ui: React.ReactElement) {
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe("ConsentBanner and consent logic", () => {
  beforeEach(() => {
    window.localStorage.clear();
    _resetAnalyticsForTest();
  });

  it("renders equal-weight Accept and Reject buttons and sends nothing before consent", () => {
    const capture = vi.fn();
    _setAnalyticsTransportForTest({ capture });

    wrap(<ConsentBanner />);

    const acceptBtn = screen.getByRole("button", { name: /accept analytics/i });
    const rejectBtn = screen.getByRole("button", { name: /reject analytics/i });
    expect(acceptBtn).toBeInTheDocument();
    expect(rejectBtn).toBeInTheDocument();

    expect(track("landed", { page: "/" })).toBe(false);
    expect(capture).not.toHaveBeenCalled();
  });

  it("persists rejection, hides banner, and keeps analytics blocked", () => {
    const capture = vi.fn();
    _setAnalyticsTransportForTest({ capture });

    wrap(<ConsentBanner />);
    fireEvent.click(screen.getByRole("button", { name: /reject analytics/i }));

    expect(getConsentStatus()).toBe("rejected");
    expect(window.localStorage.getItem(CONSENT_STORAGE_KEY)).toBe("rejected");
    expect(screen.queryByRole("region", { name: /analytics preferences/i })).not.toBeInTheDocument();

    expect(track("landed", { page: "/" })).toBe(false);
    expect(capture).not.toHaveBeenCalled();
  });

  it("persists acceptance, hides banner, and enables analytics capture", () => {
    const capture = vi.fn();
    _setAnalyticsTransportForTest({ capture });

    wrap(<ConsentBanner />);
    fireEvent.click(screen.getByRole("button", { name: /accept analytics/i }));

    expect(getConsentStatus()).toBe("accepted");
    expect(screen.queryByRole("region", { name: /analytics preferences/i })).not.toBeInTheDocument();

    expect(track("landed", { page: "/", state: "CA" })).toBe(true);
    expect(capture).toHaveBeenCalledWith("landed", { page: "/", state: "CA" });
  });
});
