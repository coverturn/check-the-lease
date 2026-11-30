import { describe, it, expect } from "vitest";
import { getStateByCode, STATE_TOTALS } from "@/lib/states";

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
});
