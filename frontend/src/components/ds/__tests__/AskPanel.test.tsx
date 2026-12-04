import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { AskPanel } from "@/components/ds/AskPanel";

describe("AskPanel (mock preview mode)", () => {
  it("builds suggested questions from real state rules, returns exact grounded answers, and disables free typing", () => {
    render(
      <LanguageProvider>
        <AskPanel stateCode="CA" stateName="California" />
      </LanguageProvider>,
    );

    const input = screen.getByLabelText("Your question");
    expect(input).toBeDisabled();
    expect(screen.getByText("Live answers switch on at launch.")).toBeInTheDocument();

    const depositBtn = screen.getByRole("button", { name: /deposit rule in California/i });
    fireEvent.click(depositBtn);

    // Returns the actual California deposit rule and Cal. Civ. Code § 1950.5 citation
    expect(screen.getByText(/return your deposit within 21 days/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /1950\.5/i })).toBeInTheDocument();
  });
});
