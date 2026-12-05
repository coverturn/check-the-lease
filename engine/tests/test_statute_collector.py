"""Offline unit tests for scripts/collect_statutes.py and CaliforniaStatuteSource."""

from __future__ import annotations

import csv
import io
import zipfile
from pathlib import Path

import httpx
import yaml

from scripts.collect_statutes import collect_statutes
from scripts.statute_sources import CaliforniaStatuteSource


def _write_test_ca_rules(pack_dir: Path) -> None:
    rules_dir = pack_dir / "rules"
    rules_dir.mkdir(parents=True, exist_ok=True)
    rules = [
        {
            "id": "us-lease.CA.001",
            "text": "Deposit cap.",
            "citation": "Cal. Civ. Code § 1950.5",
            "clause_types": [],
            "statute_refs": [],
            "applies_to": ["renter", "landlord"],
        },
        {
            "id": "us-lease.CA.002",
            "text": "Entry notice.",
            "citation": "Cal. Civ. Code § 1954",
            "clause_types": [],
            "statute_refs": [],
            "applies_to": ["renter", "landlord"],
        },
        {
            "id": "us-lease.CA.007",
            "text": "Late fee case law.",
            "citation": "Orozco v. Casimiro, 121 Cal. App. 4th Supp. 7 (2004)",
            "clause_types": [],
            "statute_refs": [],
            "applies_to": ["renter", "landlord"],
        },
    ]
    (rules_dir / "CA.yaml").write_text(yaml.safe_dump(rules, sort_keys=False), encoding="utf-8")


def _make_pubinfo_zip() -> bytes:
    """Build a minimal in-memory archive matching California pubinfo_YYYY.zip structure."""
    buf = io.BytesIO()
    row = "\t".join(
        [
            "`1`",
            "`CIV`",
            "`1950.5.`",
            "`2024`",
            "`1`",
            "`1`",
            "`2024-07-01 00:00:00`",
            "`v1`",
            "`3`",
            "`5`",
            "`4`",
            "`2`",
            "``",
            "``",
            "`LAW_SECTION_TBL_100.lob`",
            "`Y`",
            "`uid`",
            "`2024-07-01 00:00:00`",
        ]
    )
    lob_xml = (
        "<LawSection>"
        "<p>(a) This section applies to security for a rental agreement "
        "for residential property.</p>"
        "<p>(b) Security shall be returned within 21 calendar days after move-out.</p>"
        "</LawSection>"
    )
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("LAW_SECTION_TBL.dat", row + "\n")
        zf.writestr("LAW_SECTION_TBL_100.lob", lob_xml)
    return buf.getvalue()


def _range_zip_handler(zip_bytes: bytes, *, robots_text: str | None = None):
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/robots.txt"):
            if robots_text is None:
                return httpx.Response(404, text="Not found")
            return httpx.Response(200, text=robots_text)
        if url == "https://downloads.leginfo.legislature.ca.gov/":
            index_html = (
                '<html><body><a href="pubinfo_2025.zip">pubinfo_2025.zip</a></body></html>'
            )
            return httpx.Response(200, text=index_html)
        if url.endswith("/pubinfo_2025.zip"):
            if request.method == "HEAD":
                return httpx.Response(
                    200,
                    headers={
                        "Content-Length": str(len(zip_bytes)),
                        "Accept-Ranges": "bytes",
                    },
                )
            range_header = request.headers.get("range", "")
            if range_header.startswith("bytes="):
                start_s, end_s = range_header[6:].split("-", 1)
                start = int(start_s)
                end = int(end_s)
                return httpx.Response(206, content=zip_bytes[start : end + 1])
            return httpx.Response(200, content=zip_bytes)
        return httpx.Response(404, text="Not found")

    return handler


def test_california_citation_parser_handles_joined_lists_and_non_statutes() -> None:
    source = CaliforniaStatuteSource()

    targets, missing = source.parse_rule_citation(
        "us-lease.CA.011", "Cal. Civ. Code § 1942; Cal. Civ. Proc. Code § 1174.2"
    )
    assert [t.statute_ref for t in targets] == ["CA/civ-1942", "CA/ccp-1174.2"]
    assert missing == []

    targets2, missing2 = source.parse_rule_citation(
        "us-lease.CA.005", "Cal. Civ. Code §§ 827, 1946, 1946.2"
    )
    assert [t.statute_ref for t in targets2] == ["CA/civ-827", "CA/civ-1946", "CA/civ-1946.2"]
    assert missing2 == []

    targets3, missing3 = source.parse_rule_citation(
        "us-lease.CA.007", "Orozco v. Casimiro, 121 Cal. App. 4th Supp. 7 (2004)"
    )
    assert targets3 == []
    assert len(missing3) == 1


def test_collect_statutes_extracts_from_pubinfo_zip_and_records_missing(tmp_path: Path) -> None:
    _write_test_ca_rules(tmp_path)
    missing_csv = tmp_path / "review" / "statutes-missing.csv"
    sleeps: list[float] = []
    zip_bytes = _make_pubinfo_zip()

    client = httpx.Client(transport=httpx.MockTransport(_range_zip_handler(zip_bytes)))
    fetched_count, missing_count = collect_statutes(
        jurisdiction="CA",
        pack_path=tmp_path,
        review_csv=missing_csv,
        delay_seconds=0.5,
        client=client,
        sleep_fn=sleeps.append,
    )

    assert fetched_count == 1
    assert missing_count == 2  # CA.007 case law + CA.002 absent from test archive
    assert sleeps == [0.5]

    saved_md = (tmp_path / "statutes" / "CA" / "civ-1950.5.md").read_text(encoding="utf-8")
    assert "citation: Cal. Civ. Code § 1950.5" in saved_md
    assert "source_url: https://downloads.leginfo.legislature.ca.gov/pubinfo_2025.zip#" in saved_md
    assert "date_fetched:" in saved_md
    assert "(a) This section applies to security for a rental agreement" in saved_md

    updated_rules = yaml.safe_load((tmp_path / "rules" / "CA.yaml").read_text(encoding="utf-8"))
    assert updated_rules[0]["statute_refs"] == ["CA/civ-1950.5"]
    assert updated_rules[1]["statute_refs"] == []

    with missing_csv.open("r", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    assert len(rows) == 2
    assert {r["rule_id"] for r in rows} == {"us-lease.CA.002", "us-lease.CA.007"}


def test_collect_statutes_respects_robots_disallow(tmp_path: Path) -> None:
    _write_test_ca_rules(tmp_path)
    missing_csv = tmp_path / "review" / "statutes-missing.csv"
    zip_bytes = _make_pubinfo_zip()

    client = httpx.Client(
        transport=httpx.MockTransport(
            _range_zip_handler(zip_bytes, robots_text="User-agent: *\nDisallow: /\n")
        )
    )
    fetched_count, missing_count = collect_statutes(
        jurisdiction="CA",
        pack_path=tmp_path,
        review_csv=missing_csv,
        delay_seconds=0.0,
        client=client,
    )

    assert fetched_count == 0
    assert missing_count == 3
