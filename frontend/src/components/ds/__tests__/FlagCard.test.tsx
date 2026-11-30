import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { FlagCard } from "@/components/ds/FlagCard";

function wrap(ui: React.ReactElement) {
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe("FlagCard", () => {
  it("renders severity word, title, highlighted quote, law reference, and help note when open", () => {
    wrap(
      <FlagCard
        severity="high"
        title="Security deposit is too high."
        explanation="California limits deposits to one month of rent."
        quote="Tenant shall deposit $9,600.00 as a security deposit."
        matchedPhrase="$9,600.00"
        citation="Cal. Civ. Code § 1950.5"
        stateCode="CA"
        confidence="high"
        escalated={true}
        defaultOpen={true}
      />,
    );

    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Security deposit is too high.");
    expect(screen.getByText("$9,600.00").tagName).toBe("MARK");
    expect(screen.getByText(/talk to a lawyer or free legal aid/i)).toBeInTheDocument();

    // CitationChip toggles rule text from single state dataset and never duplicates §
    const chip = screen.getByRole("button", { name: /Cal\. Civ\. Code § 1950\.5/i });
    expect((chip.textContent?.match(/§/g) ?? []).length).toBe(1);
    expect(chip).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(chip);
    expect(chip).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps quote and law tucked behind Show why by default and explains How sure we are on tap", () => {
    wrap(
      <FlagCard
        severity="medium"
        title="Notice time is too short."
        explanation="California requires 24 hours notice."
        quote="Landlord may enter with 12 hours notice."
        matchedPhrase="12 hours"
        citation="Cal. Civ. Code § 1954"
        stateCode="CA"
        confidence="high"
      />,
    );

    expect(screen.queryByText("12 hours")).not.toBeInTheDocument();
    const showWhy = screen.getByRole("button", { name: /show why/i });
    expect(showWhy).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(showWhy);
    expect(showWhy).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("12 hours").tagName).toBe("MARK");

    const sureBtn = screen.getByRole("button", { name: /how sure we are/i });
    expect(sureBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(sureBtn);
    expect(sureBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/matched exact words/i)).toBeInTheDocument();
  });

  it("does not show help notice when escalated is false", () => {
    wrap(
      <FlagCard
        severity="low"
        title="Late fee is unclear."
        explanation="Ask for a clear flat dollar amount."
        escalated={false}
        defaultOpen={true}
      />,
    );

    expect(screen.getByText("Low")).toBeInTheDocument();
    expect(screen.queryByText(/talk to a lawyer or free legal aid/i)).not.toBeInTheDocument();
  });

  it("displays the quiet unchecked-law notice when verificationStatus is unverified (even collapsed)", () => {
    wrap(
      <FlagCard
        severity="medium"
        title="Late fee is unclear."
        explanation="Ask for a clear flat dollar amount."
        verificationStatus="unverified"
      />,
    );

    expect(
      screen.getByText("We have not yet checked this rule against the law."),
    ).toBeInTheDocument();
  });

  it("displays plain status notes for verified, corrected, and superseded findings", () => {
    const { rerender } = wrap(
      <FlagCard
        severity="high"
        title="Deposit cap."
        explanation="Cap applies."
        verificationStatus="corrected"
      />,
    );
    expect(screen.getByText("Checked and updated against state law.")).toBeInTheDocument();

    rerender(
      <LanguageProvider>
        <FlagCard
          severity="high"
          title="Deposit cap."
          explanation="Cap applies."
          verificationStatus="verified"
        />
      </LanguageProvider>,
    );
    expect(screen.getByText("Checked against state law.")).toBeInTheDocument();

    rerender(
      <LanguageProvider>
        <FlagCard
          severity="low"
          title="Old rule."
          explanation="Replaced."
          verificationStatus="superseded"
        />
      </LanguageProvider>,
    );
    expect(screen.getByText("This rule was replaced by a newer law.")).toBeInTheDocument();
  });
});
