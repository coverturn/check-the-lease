import { describe, expect, it } from "vitest";
import { normalizeLiveScan, type ScanIntake } from "@/lib/api";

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

// Shape returned by the engine's POST /v1/scans (engine/pipeline/models.py ScanResult).
const engineResult = {
  summary: "Four things to check.",
  key_terms: [{ label: "Rent", value: "$3,200" }],
  potential_issues: [
    {
      severity: "high",
      title: "Security deposit amount exceeds statutory limit",
      explanation: "The deposit is three months of rent.",
      citation: "Cal. Civ. Code § 1950.5",
      original_quote: "Tenant pays $9,600",
      confidence: 0.82,
      escalated: false,
      rule_id: "us-lease.CA.006",
      rule_verification: "confirmed",
      quotes: [],
      gaps: [],
    },
  ],
  missing_protections: { renter: [{ title: "No repair steps", explanation: "x", helps: "renter" }], landlord: [] },
  questions: ["Can the deposit be one month's rent?"],
  stats: { potential_issues: 1, missing_protections: 1, questions: 1 },
  confidence: 0.6,
  escalated: true,
  refused: false,
  refusal_reason: null,
  rule_ids: ["us-lease.CA.006"],
  warnings: ["w"],
  disclaimer: "",
};

describe("normalizeLiveScan", () => {
  it("gives the engine result an id, state and the report page's field shapes", () => {
    const r = normalizeLiveScan(engineResult, intake);
    expect(r.id).toMatch(/^scan-CA-en-/);
    expect(r.id).not.toContain("undefined");
    expect(r.state).toBe("CA");
    expect(r.mode).toBe("live");
    expect(r.confidence).toBe("medium");
    expect(r.scan_warnings).toEqual(["w"]);
    const issue = r.potential_issues[0];
    expect(issue.id).toBe("us-lease.CA.006-1");
    expect(issue.confidence).toBe("high");
    expect(issue.rule_ids).toEqual(["us-lease.CA.006"]);
    expect(issue.verification_status).toBe("verified");
    expect(r.stats).toEqual({ potential_issues: 1, missing_protections: 1, questions: 1 });
  });

  it("marks an unconfirmed rule as unverified", () => {
    const r = normalizeLiveScan(
      { ...engineResult, potential_issues: [{ ...engineResult.potential_issues[0], rule_verification: "not_confirmed" }] },
      intake,
    );
    expect(r.potential_issues[0].verification_status).toBe("unverified");
  });
});
