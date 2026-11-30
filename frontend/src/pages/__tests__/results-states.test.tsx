import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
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
});
