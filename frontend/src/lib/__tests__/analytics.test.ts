import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  sanitizeAnalyticsProperties,
  setConsentStatus,
  track,
  _resetAnalyticsForTest,
  _setAnalyticsTransportForTest,
} from "@/lib/analytics";

describe("analytics wrapper allow-list", () => {
  beforeEach(() => {
    window.localStorage.clear();
    _resetAnalyticsForTest();
  });

  it("drops every property not on the allow-list (PII, document text, questions, file names)", () => {
    const capture = vi.fn();
    _setAnalyticsTransportForTest({ capture });
    setConsentStatus("accepted");

    track("scan_completed", {
      state: "CA",
      language: "en",
      issue_count: 4,
      escalated: true,
      // Disallowed / sensitive properties that MUST be stripped:
      lease_text: "RESIDENTIAL LEASE AGREEMENT 1247 Vine Street",
      document_text: "Confidential lease contents",
      question: "Can my landlord keep my deposit?",
      file_name: "john-doe-lease-2026.pdf",
      filename: "john-doe-lease-2026.pdf",
      name: "John Doe",
      address: "1247 Vine Street, Los Angeles, CA",
      email: "john@example.com",
      phone: "555-0199",
      comment: "Wrong flag on paragraph 4",
      arbitrary_extra: "should be dropped",
      nested: { secret: true },
    });

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("scan_completed", {
      state: "CA",
      language: "en",
      issue_count: 4,
      escalated: true,
    });
  });

  it("strips non-primitive values even on allow-listed keys", () => {
    const cleaned = sanitizeAnalyticsProperties({
      state: { nested: "CA" },
      language: "es",
      page: "/states/ca",
    });

    expect(cleaned).toEqual({
      language: "es",
      page: "/states/ca",
    });
  });
});
