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

    expect(screen.getByText("High risk")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Security deposit is too high.");
    expect(screen.getByText("$9,600.00").tagName).toBe("MARK");
    expect(screen.getByText(/get help before you act on this one/i)).toBeInTheDocument();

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

    const sureBtn = screen.getByRole("button", { name: /match/i });
    expect(sureBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(sureBtn);
    expect(sureBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/these exact words are in your lease/i)).toBeInTheDocument();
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

    expect(screen.getByText("Low risk")).toBeInTheDocument();
    expect(screen.queryByText(/get help before you act on this one/i)).not.toBeInTheDocument();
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
      screen.getByText("Not confirmed yet. We have not compared this rule with the law's text."),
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
    expect(screen.getByText("Rule confirmed.")).toBeInTheDocument();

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
    expect(screen.getByText("Rule confirmed.")).toBeInTheDocument();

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
    expect(screen.getByText("This rule has changed. Ask free legal aid.")).toBeInTheDocument();
  });

  it("never shows Match: Exact on an unconfirmed rule and renders whatThisMeans, whatYouCanDo, and quote lang", () => {
    const { container } = wrap(
      <FlagCard
        severity="high"
        title="Your lease asks for $9,600. California limits deposits to one month."
        whatThisMeans="That is three months of rent."
        whatYouCanDo="Ask if the deposit can be one month."
        explanation="California limits deposits to one month."
        quote="Tenant pays $9,600."
        quoteLang="en"
        matchedPhrase="$9,600"
        stateCode="CA"
        confidence="high"
        verificationStatus="unverified"
        compactUnverifiedTag
        defaultOpen
      />,
    );

    expect(screen.queryByText(/exact/i)).not.toBeInTheDocument();
    expect(screen.getByText(/not sure/i)).toBeInTheDocument();
    expect(screen.getByTestId("flag-unconfirmed-tag")).toHaveTextContent("Not confirmed");
    expect(screen.getByText("That is three months of rent.")).toBeInTheDocument();
    expect(screen.getByText(/Ask if the deposit can be one month\./)).toBeInTheDocument();
    expect(container.querySelector("blockquote")).toHaveAttribute("lang", "en");
  });
});
