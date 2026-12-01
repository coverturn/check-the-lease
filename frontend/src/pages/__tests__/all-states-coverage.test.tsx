import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { getAllStates } from "@/lib/states";
import { STATE_COLOR_KEY } from "@/lib/state-colors";
import { STATE_NAMES, USStateMap } from "@/components/USStateMap";
import StateDetailPage from "@/pages/state-detail";
import CheckPage from "@/pages/check";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

const FIPS_TO_ABBR: Record<string, string> = {
  "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA",
  "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL",
  "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN",
  "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME",
  "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS",
  "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH",
  "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND",
  "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI",
  "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT",
  "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI",
  "56": "WY",
};

describe("all 56 states and territories: map, state pages, and /check flow", () => {
  const allStates = getAllStates();

  it("maps all 56 jurisdictions across us-states.json geometries, territories bar, colour map, and names", () => {
    expect(allStates).toHaveLength(56);

    const topoPath = path.resolve(__dirname, "../../../public/us-states.json");
    const topo = JSON.parse(fs.readFileSync(topoPath, "utf8")) as {
      objects: { states: { geometries: Array<{ id: string }> } };
    };
    const mapCodes = new Set(
      topo.objects.states.geometries
        .map((g) => FIPS_TO_ABBR[String(g.id).padStart(2, "0")])
        .filter(Boolean),
    );
    const territoryCodes = new Set(["DC", "PR", "GU", "VI", "AS", "MP"]);

    for (const st of allStates) {
      expect(STATE_COLOR_KEY[st.code], `Missing colour key for ${st.code}`).toBeTruthy();
      expect(STATE_NAMES[st.code], `Missing map name for ${st.code}`).toBeTruthy();
      expect(
        mapCodes.has(st.code) || territoryCodes.has(st.code),
        `${st.code} is not reachable on the map or territories bar`,
      ).toBe(true);
    }

    // Verify interactive buttons on USStateMap for AK, HI, and all 6 territories
    const onStateClick = vi.fn();
    const { unmount } = render(
      <LanguageProvider>
        <USStateMap onStateClick={onStateClick} />
      </LanguageProvider>,
    );
    for (const code of ["AK", "HI", "DC", "PR", "GU", "VI", "AS", "MP"]) {
      const btn = screen.getByRole("button", { name: new RegExp(STATE_NAMES[code].replace(/\./g, "\\."), "i") });
      fireEvent.click(btn);
      expect(onStateClick).toHaveBeenLastCalledWith(code);
    }
    unmount();
  });

  it("visits every single one of the 56 state pages and verifies plain rules, See the law, Show all, and law-check line", () => {
    for (const st of allStates) {
      window.history.pushState({}, "", `/states/${st.code.toLowerCase()}`);
      const { container, unmount } = render(
        <LanguageProvider>
          <StateDetailPage />
        </LanguageProvider>,
      );

      // Heading & CTA
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(st.name);
      const cta = screen.getByRole("link", { name: new RegExp(`Check a ${st.name.replace(/\./g, "\\.")} lease`, "i") });
      expect(cta).toHaveAttribute("href", `/check?state=${st.code}`);

      // Law-check status line
      if (st.code === "CA") {
        // California is part checked. The page must say how many, not claim all.
        expect(
          screen.getByText(/7 of 10 rules confirmed · November 30, 2026/i),
        ).toBeInTheDocument();
      } else {
        expect(
          screen.getByText("We have not matched these rules to the law yet. Get free legal help before you act."),
        ).toBeInTheDocument();
      }

      // First rule displays plain one-liner and reveals original text behind "See the law"
      const firstRule = st.rights[0];
      expect(firstRule.plain?.en).toBeTruthy();
      expect(container.textContent).toContain(firstRule.plain!.en);

      const seeLawButtons = screen.getAllByRole("button", { name: /^See the law$/i });
      expect(seeLawButtons.length).toBe(Math.min(5, st.rights.length));
      fireEvent.click(seeLawButtons[0]);
      expect(container.textContent).toContain(firstRule.text);

      // Show all button when > 5 rules
      if (st.rights.length > 5) {
        const showAll = screen.getByRole("button", {
          name: new RegExp(`Show ${st.rights.length - 5} more`, "i"),
        });
        fireEvent.click(showAll);
        const lastRule = st.rights[st.rights.length - 1];
        expect(container.textContent).toContain(lastRule.plain?.en ?? lastRule.text);
      }

      unmount();
    }
  }, 30000);

  it("supports all 56 states and territories in /check Step 1 list and /check?state=XX deep links", () => {
    // 1. All 56 appear as buttons in Step 1 list
    window.history.pushState({}, "", "/check");
    const step1 = render(
      <LanguageProvider>
        <CheckPage />
      </LanguageProvider>,
    );
    const listButtons = step1.container.querySelectorAll("ul li button");
    expect(listButtons.length).toBe(56);
    step1.unmount();

    // 2. Deep-linking /check?state=XX works for every single one of the 56 jurisdictions
    for (const st of allStates) {
      window.history.pushState({}, "", `/check?state=${st.code}`);
      const { container, unmount } = render(
        <LanguageProvider>
          <CheckPage />
        </LanguageProvider>,
      );
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/upload your lease/i);
      expect(container.textContent).toContain(st.name);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      unmount();
    }
  }, 30000);
});
