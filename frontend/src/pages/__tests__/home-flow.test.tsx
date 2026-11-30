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

describe("Home to Results mock scan flow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.pushState({}, "", "/");
  });

  it("fills the state picker when a territory/state is clicked in the map section", () => {
    render(<App />);
    const dcButton = screen.getByRole("button", { name: /Washington D\.C\. \(DC\)/i });
    fireEvent.click(dcButton);

    const select = screen.getByLabelText(/state or territory/i) as HTMLSelectElement;
    expect(select.value).toBe("DC");
  });

  it("runs a mock scan from Home to Results and renders matching counts", async () => {
    render(<App />);

    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    const leaseFile = new File(["%PDF-1.4 lease"], "lease.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput!, { target: { files: [leaseFile] } });

    const select = screen.getByLabelText(/state or territory/i);
    fireEvent.change(select, { target: { value: "CA" } });

    const submitBtn = screen.getByRole("button", { name: /^check my lease$/i });
    fireEvent.click(submitBtn);

    // Wait for the 8 mock steps (~1.6s) to complete and navigate to /results/:id
    await waitFor(
      () => {
        expect(window.location.pathname).toMatch(/^\/results\/scan-/);
      },
      { timeout: 5000 },
    );

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/high-severity/i);
    expect(screen.getByText(/4 flagged clauses/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /flagged clauses \(4\)/i })).toBeInTheDocument();
  });
});
