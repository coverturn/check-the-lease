import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { FlagCard } from "@/components/ds/FlagCard";

function wrap(ui: React.ReactElement) {
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe("FlagCard", () => {
  it("renders severity word, title, highlighted quote, citation, and escalation note", () => {
    wrap(
      <FlagCard
        severity="high"
        title="Security deposit exceeds cap."
        explanation="California limits residential deposits."
        quote="Tenant shall deposit $9,600.00 as a security deposit."
        matchedPhrase="$9,600.00"
        citation="Cal. Civ. Code § 1950.5"
        stateCode="CA"
        confidence="high"
        escalated={true}
      />,
    );

    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Security deposit exceeds cap.");
    expect(screen.getByText("$9,600.00").tagName).toBe("MARK");
    expect(screen.getByText(/get this checked by a qualified attorney/i)).toBeInTheDocument();

    // CitationChip toggles rule text from single state dataset and never duplicates §
    const chip = screen.getByRole("button", { name: /Cal\. Civ\. Code § 1950\.5/i });
    expect((chip.textContent?.match(/§/g) ?? []).length).toBe(1);
    expect(chip).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(chip);
    expect(chip).toHaveAttribute("aria-expanded", "true");
  });

  it("does not show escalation notice when escalated is false", () => {
    wrap(
      <FlagCard
        severity="low"
        title="Late fee is open-ended."
        explanation="Specify a clear flat amount."
        escalated={false}
      />,
    );

    expect(screen.getByText("Low")).toBeInTheDocument();
    expect(screen.queryByText(/get this checked by a qualified attorney/i)).not.toBeInTheDocument();
  });
});
