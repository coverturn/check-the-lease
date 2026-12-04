"""Offline tests for scripts/law toolkit and engine rules export using fake HTML and fake PDFs."""

from __future__ import annotations

import json
import os
import shutil
import stat
from datetime import date
from pathlib import Path

import httpx
import pytest
import yaml

from engine.cli import run_cli
from engine.packs import import_rules_for_place
from scripts.law import (
    DEFAULT_USER_AGENT,
    PoliteFetchError,
    PoliteHttpClient,
    build_tracker_rows,
    check_completeness,
    check_integrity,
    check_quotes,
    extract_pdf_text,
    format_tracker_table,
    read_statute_file,
    write_statute_file,
)
from scripts.law.__main__ import run_law_cli

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_DIR = REPO_ROOT / "packs" / "sample"


def _build_tiny_pdf(lines: list[str]) -> bytes:
    """Create a minimal, valid PDF 1.4 byte stream containing the given text lines."""

    def _pdf_escape(s: str) -> str:
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    stream_cmds = ["BT", "/F1 11 Tf", "50 750 Td", "14 TL"]
    for idx, line in enumerate(lines):
        esc = _pdf_escape(line)
        stream_cmds.append(f"({esc}) Tj" if idx == 0 else f"T* ({esc}) Tj")
    stream_cmds.append("ET")
    stream_bytes = ("\n".join(stream_cmds) + "\n").encode("latin-1")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        f"5 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
        + stream_bytes
        + b"endstream\nendobj\n",
    ]

    buf = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(buf))
        buf.extend(obj)

    xref_pos = len(buf)
    buf.extend(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    buf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return bytes(buf)


def test_polite_http_client_retries_robots_user_agent_and_same_host() -> None:
    seen_ua: list[str] = []
    attempts = 0
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        seen_ua.append(request.headers.get("user-agent", ""))
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text="User-agent: *\nDisallow: /private/\n")
        if request.url.path == "/flaky":
            attempts += 1
            if attempts == 1:
                return httpx.Response(503, text="Try again")
            return httpx.Response(200, text="<p>Recovered official text.</p>")
        if request.url.path == "/redirect-evil":
            return httpx.Response(302, headers={"Location": "https://evil.example/steal"})
        return httpx.Response(404)

    with PoliteHttpClient(
        client=httpx.Client(transport=httpx.MockTransport(handler)),
        max_retries=2,
        delay_seconds=0.0,
        sleep_fn=sleeps.append,
    ) as http:
        res = http.get("https://statutes.example.gov/flaky")
        assert "Recovered official text" in res.text
        assert attempts == 2
        assert sleeps == [1.5]
        assert all(ua == DEFAULT_USER_AGENT for ua in seen_ua)

        # Cached second call makes zero extra requests.
        res2 = http.get("https://statutes.example.gov/flaky")
        assert res2.text == res.text
        assert attempts == 2

        with pytest.raises(PoliteFetchError, match="robots.txt"):
            http.get("https://statutes.example.gov/private/sec1")

        with pytest.raises(PoliteFetchError, match="cross-host redirect"):
            http.get("https://statutes.example.gov/redirect-evil")


def test_collect_page_saves_front_matter_and_sha256(tmp_path: Path) -> None:
    html_page = (
        "<html><head><style>body{}</style><script>x=1</script></head>"
        "<body><nav>Site Nav</nav>"
        "<main><h1>Sec. 92.103. Obligation to Refund</h1>"
        "<p>The landlord shall refund a security deposit on or before the 30th day "
        "after the date the tenant surrenders the premises.</p></main>"
        "<footer>Footer Text</footer></body></html>"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(200, text=html_page)

    out_path = tmp_path / "TX" / "prop-92.103.md"
    with PoliteHttpClient(
        client=httpx.Client(transport=httpx.MockTransport(handler)), delay_seconds=0.0
    ) as http:
        rc = run_law_cli(
            [
                "collect",
                "page",
                "--url",
                "https://statutes.example.gov/PR/92.103",
                "--out",
                str(out_path),
                "--citation",
                "Tex. Prop. Code § 92.103",
                "--collected-by",
                "reviewer",
                "--date",
                "2026-12-01",
            ],
            http=http,
        )
    assert rc == 0
    meta, body = read_statute_file(out_path)
    assert meta["citation"] == "Tex. Prop. Code § 92.103"
    assert meta["source_url"] == "https://statutes.example.gov/PR/92.103"
    assert meta["date_fetched"] == "2026-12-01"
    assert meta["collected_by"] == "reviewer"
    assert len(meta["sha256"]) == 64
    assert "30th day" in body
    assert "Site Nav" not in body
    assert "Footer Text" not in body


def test_collect_chapter_splits_sections_and_keeps_multiple_versions_with_effective_heading(
    tmp_path: Path,
) -> None:
    chapter_html = (
        "<html><body>"
        "<p>Sec. 92.103. OBLIGATION TO REFUND.</p>"
        "<p>(a) The landlord shall refund a security deposit within 30 days.</p>"
        "<p>Sec. 92.104. RETENTION OF DEPOSIT (Effective until December 31, 2026).</p>"
        "<p>(a) Before returning a security deposit, the landlord may deduct lawful charges.</p>"
        "<p>Sec. 92.104. RETENTION OF DEPOSIT (Effective January 1, 2027).</p>"
        "<p>(a) Before returning a security deposit, the landlord must provide receipts "
        "for every deduction over $100.</p>"
        "</body></html>"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(200, text=chapter_html)

    out_dir = tmp_path / "statutes" / "TX"
    with PoliteHttpClient(
        client=httpx.Client(transport=httpx.MockTransport(handler)), delay_seconds=0.0
    ) as http:
        rc = run_law_cli(
            [
                "collect",
                "chapter",
                "--url",
                "https://statutes.example.gov/PR.92.htm",
                "--out-dir",
                str(out_dir),
                "--section-regex",
                r"^Sec\.\s+(\d+\.\d+)\.",
                "--citation-prefix",
                "Tex. Prop. Code §",
                "--slug-prefix",
                "prop-",
                "--collected-by",
                "reviewer",
                "--date",
                "2026-12-01",
            ],
            http=http,
        )
    assert rc == 0

    names = sorted(p.name for p in out_dir.glob("*.md"))
    assert names == ["prop-92.103.md", "prop-92.104-version1.md", "prop-92.104-version2.md"]

    meta1, body1 = read_statute_file(out_dir / "prop-92.104-version1.md")
    meta2, body2 = read_statute_file(out_dir / "prop-92.104-version2.md")
    assert meta1["effective"] == "Effective until December 31, 2026"
    assert meta2["effective"] == "Effective January 1, 2027"
    assert "lawful charges" in body1
    assert "receipts for every deduction over $100" in body2


def test_collect_pdf_splits_tiny_fake_pdf_and_invokes_pdftotext_binary(tmp_path: Path) -> None:
    pdf_bytes = _build_tiny_pdf(
        [
            "47-16-07.1. Real property security deposits.",
            "A lessor may not demand security in excess of one month rent.",
            "47-16-13.1. Landlord obligations (Effective until June 30, 2027).",
            "A landlord shall maintain fit and habitable residential premises.",
            "47-16-13.1. Landlord obligations (Effective July 1, 2027).",
            "A landlord shall maintain fit, habitable, and weatherized premises.",
        ]
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(
            200,
            content=pdf_bytes,
            headers={"Content-Type": "application/pdf"},
        )

    out_dir = tmp_path / "statutes" / "ND"
    with PoliteHttpClient(
        client=httpx.Client(transport=httpx.MockTransport(handler)), delay_seconds=0.0
    ) as http:
        rc_pdf = run_law_cli(
            [
                "collect",
                "pdf",
                "--url",
                "https://ndlegis.example.gov/cencode/t47c16.pdf",
                "--out-dir",
                str(out_dir),
                "--section-regex",
                r"^(\d+-\d+-\d+\.\d+)\.",
                "--citation-prefix",
                "N.D. Cent. Code §",
                "--slug-prefix",
                "ndcc-",
                "--collected-by",
                "reviewer",
                "--date",
                "2026-12-01",
            ],
            http=http,
        )
    assert rc_pdf == 0

    names = sorted(p.name for p in out_dir.glob("*.md"))
    assert names == [
        "ndcc-47-16-07.1.md",
        "ndcc-47-16-13.1-version1.md",
        "ndcc-47-16-13.1-version2.md",
    ]
    meta_v2, body_v2 = read_statute_file(out_dir / "ndcc-47-16-13.1-version2.md")
    assert meta_v2["effective"] == "Effective July 1, 2027"
    assert "weatherized premises" in body_v2

    # Also verify extract_pdf_text invokes an explicit pdftotext executable cleanly.
    fake_pdftotext = tmp_path / "fake-pdftotext"
    fake_pdftotext.write_text(
        "#!/bin/sh\necho 'Sec. 1. Extracted via pdftotext.'\n",
        encoding="utf-8",
    )
    os.chmod(fake_pdftotext, os.stat(fake_pdftotext).st_mode | stat.S_IEXEC)
    extracted = extract_pdf_text(
        pdf_bytes,
        pdftotext_bin=str(fake_pdftotext),
        allow_pypdf_fallback=False,
    )
    assert extracted == "Sec. 1. Extracted via pdftotext."


def test_integrity_and_completeness_checks_report_exact_whitespace_and_history_stubs(
    tmp_path: Path,
) -> None:
    statutes_dir = tmp_path / "statutes" / "TX"
    url_good = "https://statutes.example.gov/PR/92.103"
    url_ws = "https://statutes.example.gov/PR/92.104"
    url_bad = "https://statutes.example.gov/PR/92.105"
    url_stub = "https://statutes.example.gov/PR/92.109"

    write_statute_file(
        statutes_dir / "prop-92.103.md",
        citation="Tex. Prop. Code § 92.103",
        source_url=url_good,
        text=(
            "Sec. 92.103. Obligation to Refund.\n\n"
            "The landlord shall refund a security deposit on or before the 30th day."
        ),
        collected_by="reviewer",
        date_fetched=date(2026, 12, 1),
    )
    write_statute_file(
        statutes_dir / "prop-92.104.md",
        citation="Tex. Prop. Code § 92.104",
        source_url=url_ws,
        text="The landlord may   deduct lawful damages\nand unpaid rent from the deposit.",
        collected_by="reviewer",
        date_fetched=date(2026, 12, 1),
    )
    write_statute_file(
        statutes_dir / "prop-92.105.md",
        citation="Tex. Prop. Code § 92.105",
        source_url=url_bad,
        text="This invented paragraph does not exist on the official page at all.",
        collected_by="reviewer",
        date_fetched=date(2026, 12, 1),
    )
    # History-only / repealed stub matches its official page (passes integrity)
    # yet has no operative text (flagged by the separate completeness check).
    write_statute_file(
        statutes_dir / "prop-92.109.md",
        citation="Tex. Prop. Code § 92.109",
        source_url=url_stub,
        text=(
            "Sec. 92.109. Repealed.\n\n"
            "History: Added by Acts 1983, 68th Leg., ch. 576, Sec. 1.\n\n"
            "Editor's Note: Repealed by Acts 2021."
        ),
        collected_by="reviewer",
        date_fetched=date(2026, 12, 1),
    )

    pages = {
        url_good: (
            "<html><body><p>Sec. 92.103. Obligation to Refund.</p>"
            "<p>The landlord shall refund a security deposit on or before the 30th day.</p>"
            "</body></html>"
        ),
        url_ws: (
            "<html><body><p>The landlord may deduct lawful damages "
            "and unpaid rent from the deposit.</p></body></html>"
        ),
        url_bad: "<html><body><p>Completely different official statute wording.</p></body></html>",
        url_stub: (
            "<html><body><p>Sec. 92.109. Repealed.</p>"
            "<p>History: Added by Acts 1983, 68th Leg., ch. 576, Sec. 1.</p>"
            "<p>Editor's Note: Repealed by Acts 2021.</p></body></html>"
        ),
    }

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        body = pages.get(str(request.url))
        return httpx.Response(200, text=body) if body else httpx.Response(404)

    int_report_path = tmp_path / "integrity_report.json"
    with PoliteHttpClient(
        client=httpx.Client(transport=httpx.MockTransport(handler)), delay_seconds=0.0
    ) as http:
        int_report = check_integrity(statutes_dir, http=http)
        # CLI exits 1 because prop-92.105.md failed integrity, and still writes the JSON report.
        rc_int = run_law_cli(
            [
                "integrity",
                "--statutes-dir",
                str(statutes_dir),
                "--report-out",
                str(int_report_path),
            ],
            http=http,
        )
    assert rc_int == 1
    assert json.loads(int_report_path.read_text(encoding="utf-8"))["failed_files"] == 1

    by_file = {r.file: r for r in int_report.files}
    assert by_file["prop-92.103.md"].exact_passed is True
    assert by_file["prop-92.103.md"].passed is True
    assert by_file["prop-92.104.md"].exact_passed is False
    assert by_file["prop-92.104.md"].passed is True
    assert by_file["prop-92.105.md"].passed is False
    assert by_file["prop-92.105.md"].missing_paragraph_indices == [0]

    comp_report = check_completeness(statutes_dir)
    comp_by_file = {r.file: r for r in comp_report.files}
    assert comp_by_file["prop-92.103.md"].complete is True
    assert comp_by_file["prop-92.109.md"].complete is False
    assert comp_report.flagged_files == 1
    comp_report_path = tmp_path / "completeness_report.json"
    assert (
        run_law_cli(
            [
                "completeness",
                "--statutes-dir",
                str(statutes_dir),
                "--report-out",
                str(comp_report_path),
            ]
        )
        == 1
    )
    assert json.loads(comp_report_path.read_text(encoding="utf-8"))["flagged_files"] == 1


def test_quotes_check_export_and_tracker_cli(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    pack_dir = tmp_path / "pack"
    shutil.copytree(SAMPLE_DIR / "prompts", pack_dir / "prompts")
    (pack_dir / "rules").mkdir(parents=True)
    manifest = yaml.safe_load((SAMPLE_DIR / "pack.yaml").read_text(encoding="utf-8"))
    manifest["jurisdictions"] = {"TX": "Texas"}
    (pack_dir / "pack.yaml").write_text(
        yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8"
    )

    statutes_dir = pack_dir / "statutes" / "TX"
    url_103 = "https://statutes.example.gov/PR/92.103"
    write_statute_file(
        statutes_dir / "prop-92.103.md",
        citation="Tex. Prop. Code § 92.103",
        source_url=url_103,
        text=(
            "Sec. 92.103. The landlord shall refund a security deposit to the tenant "
            "on or before the 30th day after the date the tenant surrenders the premises."
        ),
        collected_by="reviewer",
        date_fetched=date(2026, 12, 1),
    )
    (pack_dir / "rules" / "TX.yaml").write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "text": "Draft deposit rule.",
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["TX/prop-92.103"],
                },
                {
                    "id": "us-lease.TX.002",
                    "text": "Old rule to be retired.",
                    "citation": "Tex. Prop. Code § 92.103",
                    "clause_types": ["deposit"],
                    "statute_refs": ["TX/prop-92.103"],
                },
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )

    good_rewrite = tmp_path / "TX-final.yaml"
    good_rewrite.write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "plain": "Deposit must be returned within 30 days.",
                    "text": "The landlord must refund a security deposit within 30 days.",
                    "citation": "Tex. Prop. Code § 92.103",
                    "statute_refs": ["prop-92.103.md"],
                    "quotes": [
                        {
                            "file": "prop-92.103.md",
                            "quote": "The landlord shall refund a security deposit to the tenant",
                        }
                    ],
                }
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    bad_rewrite = tmp_path / "TX-bad.yaml"
    bad_rewrite.write_text(
        yaml.safe_dump(
            [
                {
                    "id": "us-lease.TX.001",
                    "text": "Wrong.",
                    "quotes": [{"file": "prop-92.103.md", "quote": "within 7 calendar days"}],
                }
            ],
            sort_keys=False,
        ),
        encoding="utf-8",
    )

    # 5) quotes check passes on valid file and fails on bad quote.
    assert check_quotes(good_rewrite, statutes_dir).passed is True
    assert check_quotes(bad_rewrite, statutes_dir).passed is False
    assert (
        run_law_cli(
            ["quotes", "--rules-file", str(good_rewrite), "--statutes-dir", str(statutes_dir)]
        )
        == 0
    )
    assert (
        run_law_cli(
            ["quotes", "--rules-file", str(bad_rewrite), "--statutes-dir", str(statutes_dir)]
        )
        == 1
    )

    # Import good rewrite so TX.001 is confirmed and TX.002 is retired, then add TX.003 unconfirmed.
    import_rules_for_place(
        good_rewrite,
        place="TX",
        approved_by="owner",
        approved_on="2026-12-01",
        pack_path=pack_dir,
        no_audit=True,
    )
    rows = yaml.safe_load((pack_dir / "rules" / "TX.yaml").read_text(encoding="utf-8"))
    rows.append(
        {
            "id": "us-lease.TX.003",
            "text": "Unconfirmed rule.",
            "citation": "Tex. Prop. Code § 92.103",
            "clause_types": ["deposit"],
            "statute_refs": ["TX/prop-92.103"],
            "status": "not_confirmed",
        }
    )
    (pack_dir / "rules" / "TX.yaml").write_text(
        yaml.safe_dump(rows, sort_keys=False), encoding="utf-8"
    )

    # 6) python -m engine rules export --place TX
    out_dir = tmp_path / "frontend_exports"
    rc_exp = run_cli(
        [
            "rules",
            "export",
            "--place",
            "TX",
            "--pack-path",
            str(pack_dir),
            "--out-dir",
            str(out_dir),
        ]
    )
    assert rc_exp == 0
    exported = json.loads((out_dir / "TX.json").read_text(encoding="utf-8"))
    assert exported["code"] == "TX"
    assert exported["name"] == "Texas"
    assert exported["last_checked"] == "2026-12-01"
    assert exported["confirmed_count"] == 1
    assert exported["not_confirmed_count"] == 1
    assert exported["retired_count"] == 1
    r0 = exported["rules"][0]
    assert set(r0.keys()) == {
        "id",
        "plain",
        "plain_es",
        "full",
        "full_es",
        "gaps",
        "citation",
        "quotes",
        "source_url",
        "last_checked",
        "status",
        "approval_stage",
        "review_by",
        "review_reason",
    }
    assert r0["id"] == "us-lease.TX.001"
    assert r0["plain"] == "Deposit must be returned within 30 days."
    assert r0["full"] == "The landlord must refund a security deposit within 30 days."
    assert r0["source_url"] == url_103
    assert r0["last_checked"] == "2026-12-01"
    assert r0["status"] == "confirmed"
    assert r0["quotes"] == [
        {
            "file": "prop-92.103.md",
            "quote": "The landlord shall refund a security deposit to the tenant",
        }
    ]

    # 7) tracker with integrity report prints exact per-place counts.
    int_json = tmp_path / "integrity.json"
    int_json.write_text(
        json.dumps({"files": [{"place": "TX", "file": "prop-92.103.md", "passed": True}]}),
        encoding="utf-8",
    )
    t_rows = build_tracker_rows(pack_dir, integrity_report_path=int_json)
    assert len(t_rows) == 1
    assert t_rows[0].place == "TX"
    assert t_rows[0].sections_collected == 1
    assert t_rows[0].integrity_pass == 1
    assert t_rows[0].confirmed == 1
    assert t_rows[0].not_confirmed == 1
    assert t_rows[0].retired == 1
    assert t_rows[0].last_checked == "2026-12-01"

    table = format_tracker_table(t_rows)
    assert "| TX | 1 | 1 | 1 | 1 | 1 | 2026-12-01 |" in table

    capsys.readouterr()
    rc_track = run_law_cli(
        ["tracker", "--pack-path", str(pack_dir), "--integrity-report", str(int_json)]
    )
    assert rc_track == 0
    assert "| TX | 1 | 1 | 1 | 1 | 1 | 2026-12-01 |" in capsys.readouterr().out
