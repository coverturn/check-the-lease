import { describe, it, expect } from "vitest";
import { findRuleByCitation, findRuleById, getStateByCode, STATE_TOTALS } from "@/lib/states";

describe("state rule data and frontend corrections", () => {
  it("preserves headline count of 527 rules across 56 jurisdictions", () => {
    expect(STATE_TOTALS.jurisdictions).toBe(56);
    expect(STATE_TOTALS.rules).toBe(527);
  });

  it("omits superseded us-lease.CA.001 and corrects us-lease.CA.006 citation to Cal. Civ. Code § 1950.5", () => {
    const ca = getStateByCode("CA");
    expect(ca).not.toBeNull();

    const omitted = ca!.rights.find((r) => r.id === "us-lease.CA.001");
    expect(omitted).toBeUndefined();
    expect(
      ca!.rights.some((r) => r.text.includes("2 months' rent for unfurnished units; 3 months for furnished")),
    ).toBe(false);

    const ca006 = ca!.rights.find((r) => r.id === "us-lease.CA.006");
    expect(ca006).toBeDefined();
    expect(ca006!.citation).toBe("Cal. Civ. Code § 1950.5");
    expect(ca!.rights.some((r) => r.citation?.includes("1940.5(g)"))).toBe(false);
  });

  it("provides plain-language one-liners for every active California rule while keeping source text intact", () => {
    const ca = getStateByCode("CA")!;
    expect(ca.rights.length).toBe(10);
    for (const rule of ca.rights) {
      expect(rule.plain?.en).toBeTruthy();
      expect(rule.plain?.es).toBeTruthy();
      expect(rule.plain!.en).not.toMatch(/month-to-month tenancy|just cause|\bCPI\b|itemised/i);
      expect(rule.text.length).toBeGreaterThan(10);
    }
  });

  it("finds a rule by id, so a flag never shows another rule that shares its statute", () => {
    // CA.003 (21-day return) and CA.006 (one-month cap) both cite Cal. Civ. Code § 1950.5.
    const cap = findRuleById("us-lease.CA.006");
    const ret = findRuleById("us-lease.CA.003");
    expect(cap?.text).toMatch(/1 month/);
    expect(ret?.text).toMatch(/21 days/);
    expect(cap?.citation).toBe(ret?.citation);
    // The old lookup by citation returns the first match, which is the wrong rule for the cap.
    expect(findRuleByCitation("CA", cap?.citation)?.id).not.toBe("us-lease.CA.006");
    expect(findRuleById("us-lease.ZZ.001")).toBeNull();
    expect(findRuleById(undefined)).toBeNull();
  });
});
