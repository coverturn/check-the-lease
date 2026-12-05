"""Integrity, completeness, quotes, and place-by-place tracker checks for ``scripts/law``."""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Sequence
from datetime import UTC, date, datetime
from pathlib import Path

import yaml
from pydantic import BaseModel, Field

from engine.db.coverage import ReviewDueRule
from engine.packs import REVIEW_DUE_WINDOW_DAYS, load_pack
from scripts.law.collectors import extract_pdf_text
from scripts.law.http import PoliteFetchError, PoliteHttpClient, html_to_text, read_statute_file

_HISTORY_OR_NOTE_RE = re.compile(
    r"^(?:"
    r"history\s*[:.\-\u2014]|"
    r"credits?\s*[:.\-]|"
    r"editor'?s?\s+notes?\s*[:.\-]|"
    r"compiler'?s?\s+notes?\s*[:.\-]|"
    r"revisor'?s?\s+notes?\s*[:.\-]|"
    r"statutory\s+notes?\s*[:.\-]|"
    r"annotations?\s*[:.\-]|"
    r"cross[\s\-]*references?\s*[:.\-]|"
    r"source\s*[:.\-]|"
    r"prior\s+codifications?\s*[:.\-]|"
    r"emergency\s+legislation\s*[:.\-]|"
    r"notes?\s*[:.\-]|"
    r"\(?(?:added|amended|enacted|acts|laws|stats\.|p\.a\.|l\.\s*\d{4})\b"
    r")",
    re.IGNORECASE,
)
_REPEALED_OR_RESERVED_RE = re.compile(
    r"^(?:\[?\s*(?:repealed|reserved|omitted|superseded|transferred)\b[^\n]{0,120}\]?\.?)$",
    re.IGNORECASE,
)
_HEADING_ONLY_RE = re.compile(
    r"^(?:sec(?:tion)?\.?|§+)\s*[A-Za-z0-9.\-]+\.?\s*[^.\n]{0,140}\.?$",
    re.IGNORECASE,
)
MIN_OPERATIVE_CHARS = 40


def collapse_whitespace(text: str) -> str:
    """Collapse all whitespace runs into single spaces."""
    return " ".join(text.split())


def split_paragraphs(text: str) -> list[str]:
    """Split a statute body into non-empty paragraphs separated by blank lines."""
    blocks = re.split(r"\n\s*\n+", text.strip())
    return [b.strip() for b in blocks if b.strip()]


class IntegrityFileResult(BaseModel):
    """Per-file result from re-downloading ``source_url`` and matching paragraphs."""

    file: str
    place: str
    source_url: str
    total_paragraphs: int
    exact_matches: int
    whitespace_matches: int
    exact_passed: bool
    passed: bool
    missing_paragraph_indices: list[int] = Field(default_factory=list)
    error: str | None = None


class IntegrityReport(BaseModel):
    """Aggregate report returned by :func:`check_integrity`."""

    total_files: int
    passed_files: int
    exact_passed_files: int
    failed_files: int
    files: list[IntegrityFileResult] = Field(default_factory=list)


class CompletenessFileResult(BaseModel):
    """Per-file result from checking whether a statute file holds operative statutory text."""

    file: str
    place: str
    complete: bool
    operative_chars: int
    operative_paragraphs: int
    reason: str | None = None


class CompletenessReport(BaseModel):
    """Aggregate report returned by :func:`check_completeness`."""

    total_files: int
    complete_files: int
    flagged_files: int
    files: list[CompletenessFileResult] = Field(default_factory=list)


class QuoteFailure(BaseModel):
    """One quote in a rules file that failed exact substring validation."""

    rule_id: str
    file: str
    quote: str
    reason: str


class QuotesCheckReport(BaseModel):
    """Aggregate report returned by :func:`check_quotes`."""

    rules_file: str
    total_rules: int
    total_quotes: int
    passed_quotes: int
    failed_quotes: int
    passed: bool
    failures: list[QuoteFailure] = Field(default_factory=list)


class TrackerRow(BaseModel):
    """One jurisdiction row in the law-toolkit tracker table."""

    place: str
    sections_collected: int
    integrity_pass: int | None = None
    confirmed: int
    not_confirmed: int
    retired: int
    last_checked: str | None = None


def _iter_statute_files(statutes_dir: Path) -> list[tuple[str, Path]]:
    """Collect statute ``.md`` files either directly inside ``statutes_dir`` or in place subdirs."""
    if not statutes_dir.is_dir():
        raise FileNotFoundError(f"Statutes directory not found: {statutes_dir}")
    direct = sorted(
        p for p in statutes_dir.glob("*.md") if p.name.upper() not in ("COVERAGE.MD", "GAPS.MD")
    )
    if direct:
        place = statutes_dir.name.upper()
        return [(place, p) for p in direct]

    results: list[tuple[str, Path]] = []
    for sub in sorted(p for p in statutes_dir.iterdir() if p.is_dir()):
        place = sub.name.upper()
        for md in sorted(sub.glob("*.md")):
            results.append((place, md))
    return results


def check_integrity(
    statutes_dir: Path,
    *,
    http: PoliteHttpClient,
    pdf_extractor: Callable[[bytes], str] | None = None,
) -> IntegrityReport:
    """Re-download each statute file's ``source_url`` and verify every paragraph appears on page."""
    entries = _iter_statute_files(statutes_dir)
    results: list[IntegrityFileResult] = []
    text_cache: dict[str, str] = {}

    for place, md_path in entries:
        try:
            meta, body = read_statute_file(md_path)
        except Exception as exc:
            results.append(
                IntegrityFileResult(
                    file=md_path.name,
                    place=place,
                    source_url="",
                    total_paragraphs=0,
                    exact_matches=0,
                    whitespace_matches=0,
                    exact_passed=False,
                    passed=False,
                    error=f"Invalid statute file: {exc}",
                )
            )
            continue

        source_url = str(meta.get("source_url") or "").strip()
        if not source_url:
            results.append(
                IntegrityFileResult(
                    file=md_path.name,
                    place=place,
                    source_url="",
                    total_paragraphs=0,
                    exact_matches=0,
                    whitespace_matches=0,
                    exact_passed=False,
                    passed=False,
                    error="Missing source_url in front matter",
                )
            )
            continue

        base_url = source_url.split("#", 1)[0]
        if base_url not in text_cache:
            try:
                is_pdf = base_url.lower().endswith(".pdf")
                accept = (
                    "application/pdf,*/*;q=0.1"
                    if is_pdf
                    else "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1"
                )
                fetched = http.get(base_url, accept=accept)
                if is_pdf or "pdf" in fetched.content_type.lower():
                    page_text = (
                        pdf_extractor(fetched.content)
                        if pdf_extractor is not None
                        else extract_pdf_text(fetched.content)
                    )
                else:
                    page_text = html_to_text(fetched.text)
                text_cache[base_url] = page_text
            except (PoliteFetchError, Exception) as exc:
                results.append(
                    IntegrityFileResult(
                        file=md_path.name,
                        place=place,
                        source_url=source_url,
                        total_paragraphs=len(split_paragraphs(body)),
                        exact_matches=0,
                        whitespace_matches=0,
                        exact_passed=False,
                        passed=False,
                        error=str(exc),
                    )
                )
                continue

        page_text = text_cache[base_url]
        collapsed_page = collapse_whitespace(page_text)
        paragraphs = split_paragraphs(body)
        exact_hits = 0
        ws_hits = 0
        missing_indices: list[int] = []
        for idx, para in enumerate(paragraphs):
            if para in page_text:
                exact_hits += 1
            if collapse_whitespace(para) in collapsed_page:
                ws_hits += 1
            else:
                missing_indices.append(idx)

        total = len(paragraphs)
        results.append(
            IntegrityFileResult(
                file=md_path.name,
                place=place,
                source_url=source_url,
                total_paragraphs=total,
                exact_matches=exact_hits,
                whitespace_matches=ws_hits,
                exact_passed=(total > 0 and exact_hits == total),
                passed=(total > 0 and ws_hits == total),
                missing_paragraph_indices=missing_indices,
            )
        )

    passed_files = sum(1 for r in results if r.passed)
    exact_passed_files = sum(1 for r in results if r.exact_passed)
    return IntegrityReport(
        total_files=len(results),
        passed_files=passed_files,
        exact_passed_files=exact_passed_files,
        failed_files=len(results) - passed_files,
        files=results,
    )


def check_completeness(statutes_dir: Path) -> CompletenessReport:
    """Flag statute files that contain only history/notes/stubs and no operative text."""
    entries = _iter_statute_files(statutes_dir)
    results: list[CompletenessFileResult] = []

    for place, md_path in entries:
        try:
            _meta, body = read_statute_file(md_path)
        except Exception as exc:
            results.append(
                CompletenessFileResult(
                    file=md_path.name,
                    place=place,
                    complete=False,
                    operative_chars=0,
                    operative_paragraphs=0,
                    reason=f"Unreadable statute file: {exc}",
                )
            )
            continue

        paragraphs = split_paragraphs(body)
        operative: list[str] = []
        for idx, para in enumerate(paragraphs):
            cleaned = collapse_whitespace(para)
            if not cleaned:
                continue
            if _HISTORY_OR_NOTE_RE.match(cleaned):
                continue
            if _REPEALED_OR_RESERVED_RE.match(cleaned):
                continue
            if idx == 0 and _HEADING_ONLY_RE.match(cleaned):
                continue
            operative.append(cleaned)

        operative_chars = sum(len(p) for p in operative)
        if not operative or operative_chars < MIN_OPERATIVE_CHARS:
            reason = (
                "File contains only legislative history, notes, heading, or repealed/reserved stub "
                f"({operative_chars} operative chars)"
            )
            complete = False
        else:
            reason = None
            complete = True

        results.append(
            CompletenessFileResult(
                file=md_path.name,
                place=place,
                complete=complete,
                operative_chars=operative_chars,
                operative_paragraphs=len(operative),
                reason=reason,
            )
        )

    complete_count = sum(1 for r in results if r.complete)
    return CompletenessReport(
        total_files=len(results),
        complete_files=complete_count,
        flagged_files=len(results) - complete_count,
        files=results,
    )


def check_quotes(rules_file: Path, statutes_dir: Path | None = None) -> QuotesCheckReport:
    """Verify every quote in ``rules_file`` is an exact substring of its statute file.

    Supports the ``packs/audited/<ST>/final-rules.yaml`` layout: when ``statutes_dir``
    is omitted, automatically checks ``<rules_file.parent>/statutes/``. Rules with
    ``text: null`` are treated as retired (any quotes they do list are still checked).
    """
    if not rules_file.is_file():
        raise FileNotFoundError(f"Rules file not found: {rules_file}")
    if statutes_dir is None:
        candidate_beside = rules_file.parent / "statutes"
        if not candidate_beside.is_dir():
            raise FileNotFoundError(
                f"Statutes directory not found beside rules file: {candidate_beside}"
            )
        resolved_dir = candidate_beside
    else:
        if not statutes_dir.is_dir():
            raise FileNotFoundError(f"Statutes directory not found: {statutes_dir}")
        beside = rules_file.parent / "statutes"
        # If caller passed the audited root (e.g. packs/audited), resolve <ST>/statutes.
        if beside.is_dir() and statutes_dir.resolve() != beside.resolve():
            resolved_dir = beside
        else:
            resolved_dir = statutes_dir

    raw = yaml.safe_load(rules_file.read_text(encoding="utf-8"))
    if isinstance(raw, dict) and isinstance(raw.get("rules"), list):
        rules = raw["rules"]
    elif isinstance(raw, list):
        rules = raw
    else:
        raise ValueError(f"Expected list of rules in {rules_file}")

    resolved_root = resolved_dir.resolve()
    body_cache: dict[Path, str] = {}
    failures: list[QuoteFailure] = []
    total_quotes = 0
    passed_quotes = 0

    for idx, rule in enumerate(rules):
        if not isinstance(rule, dict):
            continue
        rule_id = str(rule.get("id") or f"rule#{idx}")
        quotes = rule.get("quotes") or []
        if rule.get("text") is None and not quotes:
            # Retired rule (text: null) with no quotes needs no quote verification.
            continue
        if not isinstance(quotes, list):
            failures.append(
                QuoteFailure(
                    rule_id=rule_id,
                    file="",
                    quote="",
                    reason="Field 'quotes' is not a list",
                )
            )
            continue

        for q in quotes:
            total_quotes += 1
            if not isinstance(q, dict):
                failures.append(
                    QuoteFailure(
                        rule_id=rule_id,
                        file="",
                        quote="",
                        reason="Quote entry must be a mapping with 'file' and 'quote'",
                    )
                )
                continue
            q_file = str(q.get("file") or "").strip()
            q_text = str(q.get("quote") or "").strip()
            if not q_file or not q_text:
                failures.append(
                    QuoteFailure(
                        rule_id=rule_id,
                        file=q_file,
                        quote=q_text,
                        reason="Quote entry is missing 'file' or 'quote'",
                    )
                )
                continue
            if ".." in q_file or q_file.startswith("/") or "\\" in q_file:
                failures.append(
                    QuoteFailure(
                        rule_id=rule_id,
                        file=q_file,
                        quote=q_text,
                        reason="Invalid statute filename (path traversal rejected)",
                    )
                )
                continue

            filename = q_file if q_file.endswith(".md") else f"{q_file}.md"
            candidate = (resolved_root / filename).resolve()
            if resolved_root not in candidate.parents:
                failures.append(
                    QuoteFailure(
                        rule_id=rule_id,
                        file=q_file,
                        quote=q_text,
                        reason="Statute path escapes statutes directory",
                    )
                )
                continue
            if not candidate.is_file():
                failures.append(
                    QuoteFailure(
                        rule_id=rule_id,
                        file=q_file,
                        quote=q_text,
                        reason=f"Statute file not found: {filename}",
                    )
                )
                continue

            if candidate not in body_cache:
                _meta, body = read_statute_file(candidate)
                body_cache[candidate] = collapse_whitespace(body)

            if collapse_whitespace(q_text) in body_cache[candidate]:
                passed_quotes += 1
            else:
                failures.append(
                    QuoteFailure(
                        rule_id=rule_id,
                        file=q_file,
                        quote=q_text,
                        reason=f"Quote is not an exact substring of {filename}",
                    )
                )

    return QuotesCheckReport(
        rules_file=str(rules_file),
        total_rules=len(rules),
        total_quotes=total_quotes,
        passed_quotes=passed_quotes,
        failed_quotes=len(failures),
        passed=(len(failures) == 0),
        failures=failures,
    )


def build_tracker_rows(
    pack_path: Path,
    *,
    integrity_report_path: Path | None = None,
) -> list[TrackerRow]:
    """Compute one status row per jurisdiction in ``pack_path``."""
    pack = load_pack(pack_path)

    integrity_by_place: dict[str, int] | None = None
    if integrity_report_path is not None and integrity_report_path.is_file():
        raw_rep = json.loads(integrity_report_path.read_text(encoding="utf-8"))
        integrity_by_place = {}
        for item in raw_rep.get("files", []):
            place_code = str(item.get("place") or "").upper()
            if not place_code:
                continue
            integrity_by_place.setdefault(place_code, 0)
            if item.get("passed"):
                integrity_by_place[place_code] += 1

    rows: list[TrackerRow] = []
    for code in sorted(pack.config.jurisdictions):
        statutes_dir = pack_path / "statutes" / code
        sections = len(list(statutes_dir.glob("*.md"))) if statutes_dir.is_dir() else 0
        rules = pack.rules.get(code, [])
        confirmed = sum(1 for r in rules if r.is_confirmed)
        retired = sum(1 for r in rules if r.is_inactive)
        not_confirmed = len(rules) - confirmed - retired
        checked_dates: list[date] = [
            r.effective_last_checked
            for r in rules
            if r.is_confirmed and r.effective_last_checked is not None
        ]
        last_checked = max(checked_dates).isoformat() if checked_dates else None

        integrity_pass: int | None = None
        if integrity_by_place is not None:
            integrity_pass = integrity_by_place.get(code, 0)

        rows.append(
            TrackerRow(
                place=code,
                sections_collected=sections,
                integrity_pass=integrity_pass,
                confirmed=confirmed,
                not_confirmed=not_confirmed,
                retired=retired,
                last_checked=last_checked,
            )
        )
    return rows


def build_review_due_rules(
    pack_path: Path,
    *,
    today: date | None = None,
    window_days: int = REVIEW_DUE_WINDOW_DAYS,
) -> list[ReviewDueRule]:
    """Return active rules in ``pack_path`` whose ``review_by`` is within 60 days or past."""
    pack = load_pack(pack_path)
    ref_date = today if today is not None else datetime.now(UTC).date()
    due: list[ReviewDueRule] = []
    for code in sorted(pack.config.jurisdictions):
        for rule in pack.rules.get(code, []):
            if rule.is_review_due(today=ref_date, window_days=window_days) and rule.review_by:
                due.append(
                    ReviewDueRule(
                        id=rule.id,
                        place=code,
                        review_by=rule.review_by.isoformat(),
                        review_reason=rule.review_reason,
                        overdue=rule.review_by < ref_date,
                    )
                )
    due.sort(key=lambda item: (item.review_by, item.place, item.id))
    return due


def format_tracker_table(
    rows: list[TrackerRow],
    *,
    review_due: Sequence[ReviewDueRule] | None = None,
) -> str:
    """Render tracker rows as a compact Markdown table with totals and upcoming reviews."""
    header = (
        "| Place | Sections | Integrity Pass | Confirmed "
        "| Not Confirmed | Retired | Last Checked |"
    )
    lines = [
        header,
        "|---|---:|---:|---:|---:|---:|---|",
    ]
    tot_sec = 0
    tot_int: int | None = 0 if any(r.integrity_pass is not None for r in rows) else None
    tot_conf = 0
    tot_unconf = 0
    tot_ret = 0

    for row in rows:
        tot_sec += row.sections_collected
        tot_conf += row.confirmed
        tot_unconf += row.not_confirmed
        tot_ret += row.retired
        if tot_int is not None and row.integrity_pass is not None:
            tot_int += row.integrity_pass
        int_str = str(row.integrity_pass) if row.integrity_pass is not None else "—"
        last_str = row.last_checked or "—"
        lines.append(
            f"| {row.place} | {row.sections_collected} | {int_str} | "
            f"{row.confirmed} | {row.not_confirmed} | {row.retired} | {last_str} |"
        )

    tot_int_str = str(tot_int) if tot_int is not None else "—"
    lines.append(
        f"| **Total ({len(rows)})** | **{tot_sec}** | **{tot_int_str}** | "
        f"**{tot_conf}** | **{tot_unconf}** | **{tot_ret}** | |"
    )

    if review_due:
        lines.append("")
        lines.append(f"### Rules due for review (within {REVIEW_DUE_WINDOW_DAYS} days or past)")
        lines.append("")
        lines.append("| Place | Rule ID | Review By | Status | Reason |")
        lines.append("|---|---|---|---|---|")
        for item in review_due:
            flag = "OVERDUE" if item.overdue else "DUE SOON"
            reason = item.review_reason or "—"
            lines.append(f"| {item.place} | {item.id} | {item.review_by} | {flag} | {reason} |")

    return "\n".join(lines) + "\n"
