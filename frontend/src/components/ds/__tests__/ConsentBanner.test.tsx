import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ConsentBanner, reopenConsentBanner } from "@/components/ds/ConsentBanner";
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

    const banner = screen.getByTestId("consent-banner");
    expect(banner.className).toContain("max-h-[80px]");
    expect(banner.className).toContain("sm:max-h-[64px]");
    expect(banner.className).toContain("border-t");
    expect(banner.className).toContain("shadow-none");
    expect(banner.className).not.toContain("shadow-[var(--shadow-card)]");
    expect(banner.className).not.toContain("sm:w-80");

    const acceptBtn = screen.getByRole("button", { name: /allow/i });
    const rejectBtn = screen.getByRole("button", { name: /no thanks/i });
    expect(acceptBtn).toBeInTheDocument();
    expect(rejectBtn).toBeInTheDocument();

    expect(track("landed", { page: "/" })).toBe(false);
    expect(capture).not.toHaveBeenCalled();
  });

  it("persists rejection, hides banner, and keeps analytics blocked", () => {
    const capture = vi.fn();
    _setAnalyticsTransportForTest({ capture });

    wrap(<ConsentBanner />);
    fireEvent.click(screen.getByRole("button", { name: /no thanks/i }));

    expect(getConsentStatus()).toBe("rejected");
    expect(window.localStorage.getItem(CONSENT_STORAGE_KEY)).toBe("rejected");
    expect(screen.queryByRole("region", { name: /site counts/i })).not.toBeInTheDocument();

    expect(track("landed", { page: "/" })).toBe(false);
    expect(capture).not.toHaveBeenCalled();
  });

  it("persists acceptance, hides banner, and enables analytics capture", () => {
    const capture = vi.fn();
    _setAnalyticsTransportForTest({ capture });

    wrap(<ConsentBanner />);
    fireEvent.click(screen.getByRole("button", { name: /allow/i }));

    expect(getConsentStatus()).toBe("accepted");
    expect(screen.queryByRole("region", { name: /site counts/i })).not.toBeInTheDocument();

    expect(track("landed", { page: "/", state: "CA" })).toBe(true);
    expect(capture).toHaveBeenCalledWith("landed", { page: "/", state: "CA" });
  });

  it("reopens the consent banner when triggered from Usage counts", () => {
    wrap(<ConsentBanner />);
    fireEvent.click(screen.getByRole("button", { name: /no thanks/i }));
    expect(screen.queryByRole("button", { name: /allow/i })).not.toBeInTheDocument();

    act(() => {
      reopenConsentBanner();
    });
    expect(screen.getByRole("button", { name: /allow/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /allow/i }));
    expect(getConsentStatus()).toBe("accepted");
  });
});
