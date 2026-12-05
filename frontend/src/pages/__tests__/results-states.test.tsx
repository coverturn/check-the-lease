import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import Results from "@/pages/results";

const STATES = [
  { view: "clean", heading: /we did not flag anything/i, cta: /check another lease/i },
  { view: "not-a-lease", heading: /does not look like a lease/i, cta: /try another file/i },
  { view: "wrong-state", heading: /the state does not match/i, cta: /change state/i },
  { view: "error", heading: /something went wrong/i, cta: /try again/i },
  { view: "unreadable", heading: /could not read this file/i, cta: /try another file/i },
] as const;

describe("Report designed empty and failure states (mock mode)", () => {
  it.each(STATES)(
    "renders designed state for ?view=$view with one plain sentence and one primary action",
    ({ view, heading, cta }) => {
      window.history.pushState({}, "", `/results/demo?view=${view}`);
      const { container, unmount } = render(
        <LanguageProvider>
          <Results />
        </LanguageProvider>,
      );

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(heading);
      const main = container.querySelector("main")!;
      const paragraphs = main.querySelectorAll("p");
      expect(paragraphs).toHaveLength(1);
      // Exactly one plain sentence
      const sentenceCount = (paragraphs[0].textContent ?? "")
        .split(/[.!?]+/)
        .filter((s) => /[A-Za-z]/.test(s)).length;
      expect(sentenceCount).toBe(1);

      const links = main.querySelectorAll("a");
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveTextContent(cta);
      expect(links[0]).toHaveAttribute("href", "/check");

      unmount();
    },
  );

  it("shows all lease-at-a-glance terms, all findings worst-first, and all missing items with no Show more or Show why toggles", () => {
    window.history.pushState({}, "", "/results/demo");
    const { container, unmount } = render(
      <LanguageProvider>
        <Results />
      </LanguageProvider>,
    );

    // Zero Show more or Show why buttons, zero side-menu tablists
    expect(screen.queryByRole("button", { name: /show more/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /show why/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();

    // All 3 findings visible immediately (sorted worst-first: high, high, medium)
    const flagsSection = container.querySelector("#section-flags")!;
    const articles = flagsSection.querySelectorAll("article");
    expect(articles).toHaveLength(3);
    expect(articles[0].textContent).toContain("High risk");
    expect(articles[1].textContent).toContain("High risk");
    expect(articles[2].textContent).toContain("Medium risk");

    // All 6 lease-at-a-glance terms visible immediately
    const termsSection = container.querySelector("#section-terms")!;
    expect(termsSection.querySelectorAll("dd")).toHaveLength(6);

    // All 5 missing items visible immediately (including No set late fee)
    const missingSection = container.querySelector("#section-missing")!;
    expect(missingSection.querySelectorAll("li")).toHaveLength(5);
    expect(missingSection.textContent).toContain("No set late fee");
    expect(missingSection.textContent).toContain("Ask what the late fee is, in dollars.");

    unmount();
  });
});
