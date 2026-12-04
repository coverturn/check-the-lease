"""Generate real PDF and Word (.docx) synthetic California leases for tests (audit finding 21).

Usage:
    python -m scripts.generate_test_docs
"""

from __future__ import annotations

from pathlib import Path

import docx

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT_DIR = REPO_ROOT / "engine" / "tests" / "fixtures"

SYNTHETIC_LEASE_LINES: tuple[str, ...] = (
    "RESIDENTIAL LEASE AGREEMENT - CALIFORNIA",
    "Date: March 1, 2026",
    "Landlord: Oakridge Residential LLC (invented entity)",
    "Tenant: Casey Rivera (invented name)",
    "Premises: 742 Willowbrook Lane, Apt 4C, Pasadena, CA 91101",
    "",
    "1. TERM AND MONTHLY RENT",
    "This Lease is for a twelve-month term beginning April 1, 2026.",
    "Tenant shall pay monthly rent of $2,400.00 due on the first day of each month.",
    "",
    "2. SECURITY DEPOSIT",
    "Upon signing this Lease, Tenant shall pay Landlord a security deposit of $7,200.00,",
    "equal to three months' rent, for this unfurnished apartment.",
    "Landlord will return any remaining security deposit balance within 60 days after move-out.",
    "",
    "3. LANDLORD ENTRY",
    "Landlord and its agents may enter the Premises at any time without prior written notice",
    "for routine inspections or showing the apartment.",
    "",
    "4. MAINTENANCE AND CARE",
    "Tenant agrees to keep the Premises clean and report any plumbing or heating issues promptly.",
)


def _pdf_escape(text: str) -> str:
    """Escape PDF literal string special characters."""
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_real_pdf_bytes(lines: tuple[str, ...] = SYNTHETIC_LEASE_LINES) -> bytes:
    """Build a minimal, standards-compliant PDF 1.4 document with real extractable text."""
    stream_cmds = ["BT", "/F1 11 Tf", "50 750 Td", "15 TL"]
    for idx, line in enumerate(lines):
        escaped = _pdf_escape(line)
        if idx == 0:
            stream_cmds.append(f"({escaped}) Tj")
        else:
            stream_cmds.append(f"T* ({escaped}) Tj")
    stream_cmds.append("ET")
    content_stream = "\n".join(stream_cmds).encode("latin-1")

    objects: list[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
        ),
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        (
            f"5 0 obj\n<< /Length {len(content_stream)} >>\nstream\n".encode("latin-1")
            + content_stream
            + b"\nendstream\nendobj\n"
        ),
    ]

    header = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"
    offsets: list[int] = []
    body = bytearray(header)
    for obj in objects:
        offsets.append(len(body))
        body.extend(obj)

    xref_pos = len(body)
    body.extend(f"xref\n0 {len(objects) + 1}\n".encode("latin-1"))
    body.extend(b"0000000000 65535 f \n")
    for offset in offsets:
        body.extend(f"{offset:010d} 00000 n \n".encode("latin-1"))
    body.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n"
        ).encode("latin-1")
    )
    return bytes(body)


def generate_fixtures(out_dir: Path = DEFAULT_OUT_DIR) -> tuple[Path, Path]:
    """Write real synthetic PDF and DOCX leases to ``out_dir``."""
    out_dir.mkdir(parents=True, exist_ok=True)
    pdf_path = out_dir / "synthetic-ca-lease.pdf"
    docx_path = out_dir / "synthetic-ca-lease.docx"

    pdf_path.write_bytes(build_real_pdf_bytes())

    word_doc = docx.Document()
    for line in SYNTHETIC_LEASE_LINES:
        if line:
            word_doc.add_paragraph(line)
    word_doc.save(str(docx_path))

    return pdf_path, docx_path


def main() -> int:
    pdf_path, docx_path = generate_fixtures()
    print(f"Generated {pdf_path} ({pdf_path.stat().st_size} bytes)")
    print(f"Generated {docx_path} ({docx_path.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
