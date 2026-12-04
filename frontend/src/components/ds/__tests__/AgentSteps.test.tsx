import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { AgentSteps } from "@/components/ds/AgentSteps";
import { PIPELINE_STEP_IDS, type PipelineStepState } from "@/lib/api";

function wrap(ui: React.ReactElement) {
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe("AgentSteps", () => {
  it("renders all 8 steps and marks the active step with aria-current", () => {
    const steps: PipelineStepState[] = PIPELINE_STEP_IDS.map((id, idx) => ({
      id,
      status: idx < 2 ? "done" : idx === 2 ? "active" : "pending",
    }));

    wrap(<AgentSteps steps={steps} collapsible={false} />);

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(8);
    expect(items[2]).toHaveAttribute("aria-current", "step");
    expect(items[0]).not.toHaveAttribute("aria-current");
    expect(items[4]).toHaveTextContent(/double-check/i);
    expect(items[5]).toHaveTextContent(/rank risk/i);
  });

  it("collapses to a one-line summary when all steps complete and expands on click", () => {
    const doneSteps: PipelineStepState[] = PIPELINE_STEP_IDS.map((id) => ({
      id,
      status: "done",
    }));

    wrap(<AgentSteps steps={doneSteps} collapsible defaultCollapsedWhenDone />);

    expect(screen.getByText(/all 8 steps checked/i)).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: /show steps/i }));
    expect(screen.getAllByRole("listitem")).toHaveLength(8);

    fireEvent.click(screen.getByRole("button", { name: /hide steps/i }));
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });
});
