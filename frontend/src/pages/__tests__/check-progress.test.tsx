import { describe, it, expect, vi, afterEach } from "vitest";
import { render, act, within } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import CheckPage from "@/pages/check";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Geographies: () => null,
  Geography: () => null,
}));

describe("Scan-in-progress screen", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ticks through the 4 plain-word steps with no fake percentage and respects reduced motion", () => {
    vi.useFakeTimers();
    window.history.pushState({}, "", "/check?step=progress&state=CA");

    const { container } = render(
      <LanguageProvider>
        <CheckPage />
      </LanguageProvider>,
    );

    const main = container.querySelector("main")!;
    const items = within(main).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent("Reading your lease");
    expect(items[1]).toHaveTextContent("Finding the rules for California");
    expect(items[2]).toHaveTextContent("Checking each clause");
    expect(items[3]).toHaveTextContent("Double-checking");

    // Step 1 active initially, zero fake percentage anywhere
    expect(items[0]).toHaveAttribute("aria-current", "step");
    expect(container.querySelector("main")?.textContent).not.toContain("%");

    // Advances step by step with checkmarks on completed steps
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(items[0]).toHaveTextContent("✓");
    expect(items[1]).toHaveAttribute("aria-current", "step");

    act(() => {
      vi.advanceTimersByTime(2200);
    });
    expect(items[3]).toHaveAttribute("aria-current", "step");
    expect(container.querySelector("main")?.textContent).not.toContain("%");

    // Verify reduced-motion CSS disables pulse animation and transitions
    const css = fs.readFileSync(path.resolve(__dirname, "../../index.css"), "utf8");
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    expect(css).toContain(".ctl-step-active-dot");
    expect(css).toContain("animation: none");
  });
});
