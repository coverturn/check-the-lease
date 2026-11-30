import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import Results from "@/pages/results";

const STATES = [
  { view: "clean", heading: /no big problems found/i, cta: /check another lease/i },
  { view: "not-a-lease", heading: /does not look like a lease/i, cta: /upload a lease/i },
  { view: "wrong-state", heading: /wrong state picked/i, cta: /pick the right state/i },
  { view: "error", heading: /something went wrong/i, cta: /try again/i },
  { view: "unreadable", heading: /could not read this file/i, cta: /upload another file/i },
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

  it("caps each section on the sample report before Show more, keeping only the first finding open", () => {
    window.history.pushState({}, "", "/results/demo");
    const { container, unmount } = render(
      <LanguageProvider>
        <Results />
      </LanguageProvider>,
    );

    // Flags: 3 shown initially (first open, rest closed), Show more reveals the 4th
    const flagsSection = container.querySelector("#section-flags")!;
    expect(flagsSection.querySelectorAll("article")).toHaveLength(3);
    expect(within(flagsSection as HTMLElement).getAllByRole("button", { name: /hide details/i })).toHaveLength(1);
    expect(within(flagsSection as HTMLElement).getAllByRole("button", { name: /show why/i })).toHaveLength(2);
    fireEvent.click(within(flagsSection as HTMLElement).getByRole("button", { name: /show more/i }));
    expect(flagsSection.querySelectorAll("article")).toHaveLength(4);

    // Key terms: 4 shown initially, Show more reveals all 6
    const termsSection = container.querySelector("#section-terms")!;
    expect(termsSection.querySelectorAll(".ctl-h3")).toHaveLength(4);
    fireEvent.click(within(termsSection as HTMLElement).getByRole("button", { name: /show more/i }));
    expect(termsSection.querySelectorAll(".ctl-h3")).toHaveLength(6);

    // Missing: 2 shown initially, Show more reveals all 4
    const missingSection = container.querySelector("#section-missing")!;
    expect(missingSection.querySelectorAll("h3")).toHaveLength(2);
    fireEvent.click(within(missingSection as HTMLElement).getByRole("button", { name: /show more/i }));
    expect(missingSection.querySelectorAll("h3")).toHaveLength(4);

    // Questions: 3 shown initially, Show more reveals all 5
    const qSection = container.querySelector("#section-questions")!;
    expect(qSection.querySelectorAll("li")).toHaveLength(3);
    fireEvent.click(within(qSection as HTMLElement).getByRole("button", { name: /show more/i }));
    expect(qSection.querySelectorAll("li")).toHaveLength(5);

    unmount();
  });
});
