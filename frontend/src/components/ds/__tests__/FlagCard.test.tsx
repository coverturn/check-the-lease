import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { FlagCard } from "@/components/ds/FlagCard";
import type { LoadedStateRule } from "@/lib/rule-loader";

function wrap(ui: React.ReactElement) {
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

const SAMPLE_RULE: LoadedStateRule = {
  id: "us-lease.CA.006",
  text: "California limits most deposits to one month of rent.",
  full: "California limits most deposits to one month of rent under Cal. Civ. Code § 1950.5.",
  citation: "Cal. Civ. Code § 1950.5",
  status: "confirmed",
  checked: true,
  fromAuditedFile: true,
};

describe("FlagCard", () => {
  it("renders all four parts always visible with no Show why toggle, optional location/cost, and at most one legal help link", () => {
    wrap(
      <FlagCard
        severity="high"
        title="Security deposit is too high."
        explanation="California limits deposits to one month of rent."
        quote="Tenant shall deposit $9,600.00 as a security deposit."
        matchedPhrase="$9,600.00"
        location="Section 3"
        cost="$6,400 over the usual one-month limit."
        whatYouCanDo="Ask for the deposit to be one month of rent."
        citation="Cal. Civ. Code § 1950.5"
        rule={SAMPLE_RULE}
        stateCode="CA"
        confidence="high"
        escalated={true}
      />,
    );

    expect(screen.getByTestId("finding-status-label")).toHaveTextContent("High risk");
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Security deposit is too high.");
    expect(screen.queryByRole("button", { name: /show why/i })).not.toBeInTheDocument();

    // Side-by-side parts: "Your lease says" (+ location) and "The law says"
    expect(screen.getByText("Your lease says")).toBeInTheDocument();
    expect(screen.getByTestId("finding-location")).toHaveTextContent("Section 3");
    expect(screen.getByText("$9,600.00").tagName).toBe("MARK");
    expect(screen.getByText("The law says")).toBeInTheDocument();

    // Optional cost and What to do (+ at most one Find free legal help link)
    expect(screen.getByTestId("finding-cost")).toHaveTextContent("$6,400 over the usual one-month limit.");
    expect(screen.getByTestId("finding-what-to-do")).toHaveTextContent("Ask for the deposit to be one month of rent.");
    expect(screen.getAllByRole("link", { name: /find free legal help/i })).toHaveLength(1);

    // Citation disclosure merges into one link ("Read the law: Cal. Civ. Code § 1950.5") and never duplicates §
    const chip = screen.getByRole("button", { name: /^Read the law: Cal\. Civ\. Code § 1950\.5$/i });
    expect((chip.textContent?.match(/§/g) ?? []).length).toBe(1);
    expect(chip).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(chip);
    expect(chip).toHaveAttribute("aria-expanded", "true");
  });

  it("renders nothing for location or cost when those optional fields are absent", () => {
    wrap(
      <FlagCard
        severity="medium"
        title="Notice time is too short."
        explanation="California requires 24 hours notice."
        quote="Landlord may enter with 12 hours notice."
        matchedPhrase="12 hours"
        whatYouCanDo="Ask for 24 hours notice."
        citation="Cal. Civ. Code § 1954"
        stateCode="CA"
        confidence="medium"
      />,
    );

    expect(screen.getByText("12 hours").tagName).toBe("MARK");
    expect(screen.queryByTestId("finding-location")).not.toBeInTheDocument();
    expect(screen.queryByTestId("finding-cost")).not.toBeInTheDocument();
    expect(screen.queryByText(/what it could cost/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /find free legal help/i })).not.toBeInTheDocument();
  });

  it("suppresses per-card unverified warning by default and shows it only when showPerCardUnverifiedNote is true", () => {
    const { rerender } = wrap(
      <FlagCard
        severity="medium"
        title="Late fee is unclear."
        explanation="Ask for a clear flat dollar amount."
        verificationStatus="unverified"
      />,
    );

    expect(screen.queryByTestId("flag-verification-line")).not.toBeInTheDocument();

    rerender(
      <LanguageProvider>
        <FlagCard
          severity="medium"
          title="Late fee is unclear."
          explanation="Ask for a clear flat dollar amount."
          verificationStatus="unverified"
          showPerCardUnverifiedNote={true}
        />
      </LanguageProvider>,
    );
    expect(screen.getByTestId("flag-verification-line")).toHaveTextContent(
      "Not confirmed yet. We have not compared this rule with the law's text.",
    );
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
          severity="high"
          title="Deposit cap."
          explanation="Cap applies."
          verificationStatus="superseded"
        />
      </LanguageProvider>,
    );
    expect(screen.getByText("This rule has changed. Ask free legal aid.")).toBeInTheDocument();
  });

  it("replaces MATCH: NOT SURE with plain words and never shows Exact wording match on an unconfirmed rule", () => {
    wrap(
      <FlagCard
        severity="high"
        title="Your lease asks for $9,600. California limits deposits to one month."
        whatYouCanDo="Ask if the deposit can be one month."
        explanation="California limits deposits to one month."
        quote="Tenant pays $9,600."
        quoteLang="en"
        matchedPhrase="$9,600"
        stateCode="CA"
        confidence="high"
        verificationStatus="unverified"
      />,
    );

    expect(screen.queryByText(/clearly matches/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/MATCH:/i)).not.toBeInTheDocument();
    expect(screen.getByTestId("finding-match-note")).toHaveTextContent(
      "This line may match the rule. Ask free legal help to check.",
    );
    expect(document.querySelector('blockquote[lang="en"]')).not.toBeNull();
  });
});
