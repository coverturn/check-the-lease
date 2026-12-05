import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import App from "@/App";

// Mock react-simple-maps so jsdom does not attempt a network fetch for /us-states.json
vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

describe("Home to Check to Results flow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.pushState({}, "", "/");
  });

  it("links from Home 'Or browse rules by state' straight to /states (map is tablet and desktop only)", async () => {
    render(<App />);
    expect(screen.getByTestId("home-state-map")).toHaveClass("hidden", "md:block");
    const browseStatesLink = screen.getByRole("link", { name: /^or browse rules by state$/i });
    expect(browseStatesLink).toHaveAttribute("href", "/states");
    fireEvent.click(browseStatesLink);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/states");
    });
    expect(await screen.findByRole("heading", { level: 1 }, { timeout: 5000 })).toHaveTextContent(
      /state rules/i,
    );
  });

  it("runs a mock scan through /check steps 1 to 4 and lands on the report", async () => {
    render(<App />);

    // Home hero CTA opens /check
    const heroButtons = screen.getAllByRole("link", { name: /check my lease/i });
    fireEvent.click(heroButtons[heroButtons.length - 1]);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/check");
    });

    // Step 1: tap California -> goes straight to Step 2 with no Next button and no map
    expect(await screen.findByRole("heading", { level: 1 }, { timeout: 5000 })).toHaveTextContent(
      /which state/i,
    );
    expect(screen.getByText(/tap your state to continue\./i)).toBeInTheDocument();
    expect(screen.queryByTestId("mock-us-map")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^next$/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /California/i }));

    // Step 2: Have you signed it? (one tap)
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/have you signed it/i);
    fireEvent.click(screen.getByRole("button", { name: /^not yet$/i }));

    // Step 3: Who are you? (one tap)
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/who are you/i);
    fireEvent.click(screen.getByRole("button", { name: /^i am renting$/i }));

    // Step 4: upload opens cleanly with ZERO error before Check my lease is tapped
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/upload your lease/i);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Tapping Check my lease without a file shows the error
    fireEvent.click(screen.getByRole("button", { name: /^check my lease$/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/choose your lease file first/i);

    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    const leaseFile = new File(["%PDF-1.4 lease"], "lease.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput!, { target: { files: [leaseFile] } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^check my lease$/i }));

    // Progress screen ticks through and navigates to /results/:id?stage=before&role=renter
    await waitFor(
      () => {
        expect(window.location.pathname).toMatch(/^\/results\/scan-/);
      },
      { timeout: 6000 },
    );

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/we found 3 things to check/i);
    expect(screen.getByRole("heading", { name: /things to check \(3\)/i })).toBeInTheDocument();
  });

  it("skips Step 1 when arriving from a state portal (?state=CA)", async () => {
    window.history.pushState({}, "", "/check?state=CA");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/have you signed it/i);
  });
});
