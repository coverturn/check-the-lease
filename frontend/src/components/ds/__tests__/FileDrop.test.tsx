import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { FileDrop, MAX_LEASE_FILE_BYTES } from "@/components/ds/FileDrop";

function wrap(ui: React.ReactElement) {
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe("FileDrop", () => {
  it("accepts a valid PDF file and invokes onFileChange", () => {
    const onFileChange = vi.fn();
    wrap(<FileDrop file={null} onFileChange={onFileChange} />);

    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();

    const pdf = new File(["%PDF-1.4 sample lease"], "my-lease.pdf", { type: "application/pdf" });
    fireEvent.change(input!, { target: { files: [pdf] } });

    expect(onFileChange).toHaveBeenCalledWith(pdf);
  });

  it("shows an error for an unsupported file type", () => {
    const onFileChange = vi.fn();
    wrap(<FileDrop file={null} onFileChange={onFileChange} />);

    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    const exe = new File(["binary"], "malware.exe", { type: "application/octet-stream" });
    fireEvent.change(input!, { target: { files: [exe] } });

    expect(onFileChange).toHaveBeenCalledWith(null);
    expect(screen.getByRole("alert")).toHaveTextContent(/can't read that file type/i);
  });

  it("shows an error when file exceeds 25 MB", () => {
    const onFileChange = vi.fn();
    wrap(<FileDrop file={null} onFileChange={onFileChange} />);

    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    const oversized = new File(["x"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(oversized, "size", { value: MAX_LEASE_FILE_BYTES + 1 });

    fireEvent.change(input!, { target: { files: [oversized] } });

    expect(onFileChange).toHaveBeenCalledWith(null);
    expect(screen.getByRole("alert")).toHaveTextContent(/25 MB/i);
  });

  it("displays selected file details and allows removing it", () => {
    const onFileChange = vi.fn();
    const pdf = new File(["hello"], "apartment-lease.pdf", { type: "application/pdf" });
    wrap(<FileDrop file={pdf} onFileChange={onFileChange} />);

    expect(screen.getByText("apartment-lease.pdf")).toBeInTheDocument();
    const removeBtn = screen.getByRole("button", { name: /remove file/i });
    fireEvent.click(removeBtn);

    expect(onFileChange).toHaveBeenCalledWith(null);
  });
});
