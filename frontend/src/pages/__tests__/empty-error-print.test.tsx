import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { LanguageProvider } from "@/contexts/LanguageContext";
import * as api from "@/lib/api";
import CheckPage from "@/pages/check";
import ResultsPage from "@/pages/results";
import StateDetailPage from "@/pages/state-detail";

vi.mock("react-simple-maps", () => ({
  ComposableMap: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-us-map">{children}</div>
  ),
  Geographies: () => null,
  Geography: () => null,
}));

function renderWithLang(lang: "en" | "es", ui: React.ReactElement) {
  window.localStorage.setItem("ctl-lang", lang);
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe("empty, error, slow-scan cancel, unsupported-place, and print states (EN & ES)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.setItem("ctl-lang", "en");
  });

  it("handles no file, wrong file type, and file too large in EN and ES", () => {
    for (const [lang, expected] of [
      [
        "en",
        {
          next: /^Next$/i,
          noFile: "Add your lease first.",
          wrongType: "We can't read that file type. Use PDF, Word or text.",
          tooLarge: "That file is too big. The limit is 25 MB.",
        },
      ],
      [
        "es",
        {
          next: /^Siguiente$/i,
          noFile: "Sube tu contrato primero.",
          wrongType: "No podemos leer ese tipo de archivo. Usa PDF, Word o texto.",
          tooLarge: "Ese archivo es muy grande. El límite es 25 MB.",
        },
      ],
    ] as const) {
      window.history.pushState({}, "", "/check?step=2&state=CA");
      const view = renderWithLang(lang, <CheckPage />);

      // 1. No file -> error only after tapping Next
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: expected.next }));
      expect(screen.getByRole("alert")).toHaveTextContent(expected.noFile);

      // 2. Wrong file type (.jpg)
      const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
      const badFile = new File(["img"], "photo.jpg", { type: "image/jpeg" });
      fireEvent.change(input, { target: { files: [badFile] } });
      expect(screen.getByRole("alert")).toHaveTextContent(expected.wrongType);

      // 3. File too large (> 25 MB)
      const bigFile = new File(["x"], "huge.pdf", { type: "application/pdf" });
      Object.defineProperty(bigFile, "size", { value: 26 * 1024 * 1024 });
      fireEvent.change(input, { target: { files: [bigFile] } });
      expect(screen.getByRole("alert")).toHaveTextContent(expected.tooLarge);

      view.unmount();
    }
  });

  it("handles engine unreachable (network error) with retry in EN and ES", async () => {
    for (const [lang, expected] of [
      [
        "en",
        {
          sample: /Try our sample lease/i,
          next: /^Next$/i,
          submit: /^Check my lease$/i,
          networkErr: "We could not connect. Check your internet and try again.",
          retry: /^Try again$/i,
        },
      ],
      [
        "es",
        {
          sample: /Prueba un contrato de ejemplo/i,
          next: /^Siguiente$/i,
          submit: /^Revisar mi contrato$/i,
          networkErr: "No pudimos conectar. Revisa tu internet y prueba otra vez.",
          retry: /^Intentar de nuevo$/i,
        },
      ],
    ] as const) {
      vi.spyOn(api, "runScan").mockRejectedValueOnce(
        new api.ApiError("Network failed", 0, "network"),
      );

      window.history.pushState({}, "", "/check?step=2&state=CA");
      const view = renderWithLang(lang, <CheckPage />);
      fireEvent.click(screen.getByRole("button", { name: expected.sample }));
      fireEvent.click(screen.getByRole("button", { name: expected.next }));
      fireEvent.click(screen.getByRole("button", { name: expected.submit }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(expected.networkErr);
      });
      expect(screen.getByRole("button", { name: expected.retry })).toBeInTheDocument();

      view.unmount();
    }
  });

  it("shows progress on a slow engine and allows cancelling cleanly via AbortSignal in EN and ES", async () => {
    for (const [lang, expected] of [
      [
        "en",
        {
          sample: /Try our sample lease/i,
          next: /^Next$/i,
          submit: /^Check my lease$/i,
          slowText: "Taking longer than usual. You can wait or cancel.",
          cancel: /^Cancel$/i,
          backHeading: "A bit about you.",
        },
      ],
      [
        "es",
        {
          sample: /Prueba un contrato de ejemplo/i,
          next: /^Siguiente$/i,
          submit: /^Revisar mi contrato$/i,
          slowText: "Tarda más de lo normal. Puedes esperar o cancelar.",
          cancel: /^Cancelar$/i,
          backHeading: "Un poco sobre ti.",
        },
      ],
    ] as const) {
      let capturedSignal: AbortSignal | undefined;
      vi.spyOn(api, "runScan").mockImplementation(
        (_file, _intake, opts) =>
          new Promise((_resolve, reject) => {
            capturedSignal = opts?.signal;
            opts?.signal?.addEventListener("abort", () => {
              reject(new api.ApiError("Scan cancelled.", 0, "aborted"));
            });
          }),
      );

      window.history.pushState({}, "", "/check?step=2&state=CA&slow=1");
      const view = renderWithLang(lang, <CheckPage />);
      fireEvent.click(screen.getByRole("button", { name: expected.sample }));
      fireEvent.click(screen.getByRole("button", { name: expected.next }));
      fireEvent.click(screen.getByRole("button", { name: expected.submit }));

      await waitFor(() => {
        expect(screen.getByTestId("scan-cancel-btn")).toBeInTheDocument();
      });
      expect(view.container.textContent).toContain(expected.slowText);
      expect(capturedSignal?.aborted).toBe(false);

      // Cancel aborts the in-flight request and returns cleanly to Step 3 with no error alert
      fireEvent.click(screen.getByRole("button", { name: expected.cancel }));
      expect(capturedSignal?.aborted).toBe(true);
      await waitFor(() => {
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(expected.backHeading);
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();

      view.unmount();
    }
  });

  it("handles zero findings and unsupported place states in EN and ES", () => {
    for (const [lang, expected] of [
      [
        "en",
        {
          cleanTitle: "We did not flag anything.",
          unsupportedCheck: "We do not cover that place yet. Pick a state or territory below.",
          unsupportedResult: "We do not cover that place yet.",
          stateNotFound: "We could not find that place.",
        },
      ],
      [
        "es",
        {
          cleanTitle: "No marcamos nada.",
          unsupportedCheck: "Todavía no cubrimos ese lugar. Elige un estado o territorio abajo.",
          unsupportedResult: "Todavía no cubrimos ese lugar.",
          stateNotFound: "No encontramos ese lugar.",
        },
      ],
    ] as const) {
      // Zero findings (?view=clean)
      window.history.pushState({}, "", "/results/demo?view=clean");
      let view = renderWithLang(lang, <ResultsPage id="demo" />);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(expected.cleanTitle);
      view.unmount();

      // Unsupported place in /check?state=ZZ
      window.history.pushState({}, "", "/check?state=ZZ");
      view = renderWithLang(lang, <CheckPage />);
      expect(screen.getByRole("alert")).toHaveTextContent(expected.unsupportedCheck);
      view.unmount();

      // Unsupported place in /check Step 1 search
      window.history.pushState({}, "", "/check?step=1");
      view = renderWithLang(lang, <CheckPage />);
      const searchInput = view.container.querySelector("#check-state-search") as HTMLInputElement;
      fireEvent.change(searchInput, { target: { value: "Atlantis" } });
      expect(screen.getByTestId("check-state-no-match")).toHaveTextContent(expected.unsupportedCheck);
      view.unmount();

      // Unsupported place in /results/demo?view=unsupported-place
      window.history.pushState({}, "", "/results/demo?view=unsupported-place");
      view = renderWithLang(lang, <ResultsPage id="demo" />);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(expected.unsupportedResult);
      view.unmount();

      // Unsupported place in /states/zz
      window.history.pushState({}, "", "/states/zz");
      view = renderWithLang(lang, <StateDetailPage />);
      expect(view.container.textContent).toContain(expected.stateNotFound);
      view.unmount();
    }
  });

  it("expands all report findings and questions on beforeprint and defines A4/US-Letter-safe print CSS", () => {
    window.history.pushState({}, "", "/results/demo");
    const view = renderWithLang("en", <ResultsPage id="demo" />);

    // Before print, only 3 of 4 flags are rendered and only card 1 has its quote open
    expect(view.container.querySelectorAll("#section-flags article").length).toBe(3);

    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });

    // During print, all 4 findings expand and show their quotes/rules
    expect(view.container.querySelectorAll("#section-flags article").length).toBe(4);
    expect(view.container.textContent).toContain("Late rent adds a fee set by Landlord alone.");

    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(view.container.querySelectorAll("#section-flags article").length).toBe(3);
    view.unmount();

    // Verify print stylesheet rules support both A4 & US Letter, hide nav/buttons, and show links as text
    const css = fs.readFileSync(path.resolve(__dirname, "../../index.css"), "utf8");
    const printBlock = css.slice(css.indexOf("@media print"));
    expect(printBlock).toContain("@page");
    expect(printBlock).not.toMatch(/size:\s*(letter|a4)/i);
    expect(printBlock).toContain("header");
    expect(printBlock).toContain("nav");
    expect(printBlock).toContain("button");
    expect(printBlock).toContain('content: " (" attr(href) ")"');
  });
});
