"""Plain-code daily source fetcher and SHA-256 fingerprint diff checker (no AI in the loop).

Fetches each official page politely (one at a time, real User-Agent, robots.txt obeyed,
same-host redirect checks, at most 2 retries, optional on-disk cache), saves the fetched
page + SHA-256 fingerprint, and downgrades dependent rules to ``unverified`` whenever a
fingerprint changes. Never calls a language model and never upgrades a rule to ``verified``.
"""

from __future__ import annotations

import hashlib
import json
import re
import time
from collections.abc import Callable
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import httpx
import yaml

from engine.packs import StatuteDocument, load_pack
from engine.sources.register import (
    build_source_register,
    fingerprint_text,
    load_source_register,
    normalize_source_text,
    normalize_statute_ref,
    save_source_register,
)
from engine.sources.schema import (
    SourceDiffItem,
    SourceEntry,
    SourceRegister,
    SourcesCheckReport,
)

USER_AGENT = (
    "CheckTheLeaseSourceMonitor/2.0 (+https://github.com/coverturn/check-the-lease)"
)
MAX_RETRIES = 2
MAX_REDIRECTS = 5
UNREACHABLE_ALERT_THRESHOLD = 3

# Callable signature for injectable fetchers in tests or bulk-archive handlers:
# (entry, client) -> (raw_text | None, error_reason | None)
SourceFetcher = Callable[[SourceEntry, httpx.Client], tuple[str | None, str | None]]


def _normalized_host(url: str) -> str:
    return (urlparse(url).hostname or "").lower().removeprefix("www.")


def _same_host(a: str, b: str) -> bool:
    parsed = urlparse(b)
    if parsed.scheme not in ("http", "https"):
        return False
    ha, hb = _normalized_host(a), _normalized_host(b)
    return bool(ha) and ha == hb


class _RobotsCache:
    """Per-origin robots.txt cache for polite source checking."""

    def __init__(self, user_agent: str = USER_AGENT) -> None:
        self.user_agent = user_agent
        self._cache: dict[str, tuple[RobotFileParser | None, str | None]] = {}

    def check(self, url: str, client: httpx.Client) -> tuple[bool, str | None]:
        parsed = urlparse(url)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        if origin not in self._cache:
            robots_url = f"{origin}/robots.txt"
            parser = RobotFileParser()
            try:
                resp = client.get(
                    robots_url,
                    headers={"User-Agent": self.user_agent, "Accept": "text/plain, */*;q=0.1"},
                )
                if resp.status_code == 200:
                    parser.parse(resp.text.splitlines())
                    self._cache[origin] = (parser, None)
                elif resp.status_code in (404, 410):
                    self._cache[origin] = (None, None)
                else:
                    self._cache[origin] = (
                        None,
                        f"robots.txt returned HTTP {resp.status_code} on {parsed.netloc}",
                    )
            except httpx.HTTPError as exc:
                self._cache[origin] = (
                    None,
                    f"robots.txt fetch error on {parsed.netloc}: {type(exc).__name__}",
                )

        cached_parser, err = self._cache[origin]
        if err is not None:
            return False, err
        if cached_parser is None:
            return True, None
        if not cached_parser.can_fetch(self.user_agent, url):
            return False, f"Disallowed by robots.txt on {parsed.netloc}"
        return True, None


def fetch_official_page(
    url: str,
    client: httpx.Client,
    robots: _RobotsCache,
    *,
    max_retries: int = MAX_RETRIES,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> tuple[str | None, str | None]:
    """Fetch one official page politely with robots.txt, same-host redirects, and <=2 retries."""
    base_url = url.split("#", 1)[0]
    retries = min(max(0, max_retries), MAX_RETRIES)
    headers = {"User-Agent": USER_AGENT, "Accept": "text/html,text/plain,application/xml;q=0.9"}
    last_error = "Unknown fetch error"

    for attempt in range(retries + 1):
        current_url = base_url
        try:
            for _hop in range(MAX_REDIRECTS + 1):
                allowed, reason = robots.check(current_url, client)
                if not allowed:
                    return None, reason or "Disallowed by robots.txt"

                resp = client.get(current_url, headers=headers, follow_redirects=False)
                if resp.status_code in (301, 302, 303, 307, 308):
                    location = resp.headers.get("location")
                    if not location:
                        return None, f"Redirect HTTP {resp.status_code} missing Location"
                    next_url = urljoin(current_url, location)
                    if not _same_host(current_url, next_url):
                        return (
                            None,
                            f"Refused cross-host redirect to {urlparse(next_url).netloc}",
                        )
                    current_url = next_url
                    continue

                if resp.status_code == 200:
                    return resp.text, None
                if resp.status_code in (403, 404, 410):
                    return None, f"HTTP {resp.status_code} on {urlparse(current_url).netloc}"
                last_error = f"HTTP {resp.status_code} on {urlparse(current_url).netloc}"
                break
            else:
                return None, "Too many redirects"
        except httpx.HTTPError as exc:
            last_error = f"{type(exc).__name__} on {urlparse(current_url).netloc}"

        if attempt < retries:
            sleep_fn(1.5 * (attempt + 1))

    return None, last_error


def _save_snapshot(
    snapshots_dir: Path,
    entry: SourceEntry,
    raw_text: str,
    sha256: str,
    checked_date: date,
) -> Path:
    """Save fetched page text and SHA-256 fingerprint metadata under ``snapshots/<date>/``."""
    slug = re.sub(r"[^A-Za-z0-9._-]+", "_", entry.statute_ref.replace("/", "_"))
    day_dir = snapshots_dir / checked_date.isoformat() / entry.jurisdiction_code
    day_dir.mkdir(parents=True, exist_ok=True)
    text_path = day_dir / f"{slug}.txt"
    meta_path = day_dir / f"{slug}.meta.json"
    text_path.write_text(normalize_source_text(raw_text) + "\n", encoding="utf-8")
    meta_path.write_text(
        json.dumps(
            {
                "statute_ref": entry.statute_ref,
                "jurisdiction_code": entry.jurisdiction_code,
                "citation": entry.citation,
                "source_url": entry.source_url,
                "date_fetched": checked_date.isoformat(),
                "sha256": sha256,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    return text_path


def _downgrade_rules_in_verification_yaml(
    verification_path: Path,
    rule_ids: list[str],
    *,
    checked_date: date,
    source_url: str,
) -> list[str]:
    """Downgrade verified/corrected rules in ``verification.yaml`` to ``unverified``.

    Plain-code safety invariant: this function can ONLY downgrade checked rules to
    ``unverified`` — it can never raise any rule to ``verified`` or ``corrected``.
    """
    if not rule_ids or not verification_path.is_file():
        return []
    raw_data = yaml.safe_load(verification_path.read_text(encoding="utf-8"))
    if not isinstance(raw_data, dict) or not isinstance(raw_data.get("rules"), dict):
        return []
    records: dict[str, Any] = dict(raw_data["rules"])

    downgraded: list[str] = []
    for rule_id in rule_ids:
        rec = records.get(rule_id)
        if not isinstance(rec, dict):
            continue
        status = str(rec.get("status", "unverified"))
        if status in ("verified", "corrected"):
            records[rule_id] = {
                "status": "unverified",
                "checked_on": checked_date.isoformat(),
                "source_url": source_url,
                "checked_by": rec.get("checked_by"),
                "quote": None,
            }
            downgraded.append(rule_id)

    if downgraded:
        verification_path.write_text(
            yaml.safe_dump(
                {"rules": dict(sorted(records.items()))},
                allow_unicode=True,
                sort_keys=True,
                width=120,
            ),
            encoding="utf-8",
        )
    return downgraded


def _downgrade_rules_in_rules_yaml(
    pack_path: Path,
    jurisdiction_code: str,
    statute_ref: str,
    rule_ids: list[str],
) -> list[str]:
    """Downgrade confirmed rules referencing ``statute_ref`` to ``not_confirmed``.

    Matches any rule whose ``statute_refs`` (or ``quotes[].file``) resolve to ``statute_ref``
    or whose ``id`` is in ``rule_ids``. Never touches retired rules and never upgrades a rule.
    """
    rules_file = pack_path / "rules" / f"{jurisdiction_code}.yaml"
    if not rules_file.is_file():
        return []
    raw_rules = yaml.safe_load(rules_file.read_text(encoding="utf-8"))
    if not isinstance(raw_rules, list):
        return []

    target_ids = set(rule_ids)
    downgraded: list[str] = []
    changed = False
    for rule_dict in raw_rules:
        if not isinstance(rule_dict, dict):
            continue
        rid = str(rule_dict.get("id") or "")
        if rule_dict.get("retired") or rule_dict.get("status") == "retired":
            continue
        refs = [
            normalize_statute_ref(jurisdiction_code, str(r))
            for r in (rule_dict.get("statute_refs") or [])
        ]
        quote_refs = [
            normalize_statute_ref(jurisdiction_code, str(q.get("file") or ""))
            for q in (rule_dict.get("quotes") or [])
            if isinstance(q, dict) and q.get("file")
        ]
        if rid not in target_ids and statute_ref not in refs and statute_ref not in quote_refs:
            continue
        if rule_dict.get("status") == "confirmed":
            rule_dict["status"] = "not_confirmed"
            downgraded.append(rid)
            changed = True

    if changed:
        rules_file.write_text(
            yaml.safe_dump(raw_rules, allow_unicode=True, sort_keys=False, width=100),
            encoding="utf-8",
        )
    return downgraded


def _matches_stored_fingerprint(
    raw_fetched: str,
    stored_sha256: str,
    statute_doc: StatuteDocument | None,
) -> bool:
    """Return True when fetched content matches stored sha256 or is formatting-only identical."""
    norm_sha = fingerprint_text(raw_fetched)
    raw_sha = hashlib.sha256(raw_fetched.encode("utf-8")).hexdigest()
    if norm_sha == stored_sha256 or raw_sha == stored_sha256:
        return True
    if statute_doc is not None:
        doc_norm_sha = fingerprint_text(statute_doc.text)
        doc_raw_sha = hashlib.sha256(statute_doc.text.encode("utf-8")).hexdigest()
        # If the statute file's stored sha256 represents its own text (raw or normalised)
        # and the fetched page normalises to that exact text, ignore HTML/whitespace churn.
        if stored_sha256 in (doc_norm_sha, doc_raw_sha) and norm_sha == doc_norm_sha:
            return True
    return False


def check_sources(
    pack_path: Path,
    *,
    register_path: Path | None = None,
    report_path: Path | None = None,
    snapshots_dir: Path | None = None,
    client: httpx.Client | None = None,
    fetcher: SourceFetcher | None = None,
    delay_seconds: float = 1.0,
    save_snapshots: bool = True,
    update_files: bool = True,
    sleep_fn: Callable[[float], None] = time.sleep,
    today: date | None = None,
) -> SourcesCheckReport:
    """Run plain-code daily fetch and SHA-256 fingerprint diff across registered sources.

    Anchors each source's ``source_url`` and ``sha256`` directly on the statute files' own
    front matter (preserving failure streaks from ``sources.yaml`` when present). When a
    fetched page's fingerprint changes, downgrades every rule referencing that statute file
    to ``not_confirmed`` (and ``unverified`` in ``verification.yaml`` if present).
    """
    pack = load_pack(pack_path)
    reg_file = register_path or (pack_path / "sources.yaml")
    existing_reg = load_source_register(reg_file) if reg_file.is_file() else None
    register = build_source_register(pack, existing=existing_reg)

    checked_date = today or datetime.now(UTC).date()
    checked_at = datetime.now(UTC).isoformat()
    snap_root = snapshots_dir or (pack_path / "snapshots")
    verification_path = pack_path / "verification.yaml"

    robots = _RobotsCache(user_agent=USER_AGENT)
    owns_client = client is None
    active_client = client if client is not None else httpx.Client(timeout=30.0)

    items: list[SourceDiffItem] = []
    updated_sources: dict[str, SourceEntry] = {}
    all_downgraded: list[str] = []
    repeatedly_unreachable: list[str] = []
    unchanged_count = 0
    changed_count = 0
    unreachable_count = 0

    try:
        ordered_refs = sorted(register.sources)
        for idx, ref in enumerate(ordered_refs):
            entry = register.sources[ref]
            if idx > 0 and delay_seconds > 0:
                sleep_fn(delay_seconds)

            if fetcher is not None:
                raw_text, err = fetcher(entry, active_client)
            else:
                raw_text, err = fetch_official_page(
                    entry.source_url,
                    active_client,
                    robots,
                    sleep_fn=sleep_fn,
                )

            if err is not None or raw_text is None:
                failures = entry.consecutive_failures + 1
                alert = failures >= UNREACHABLE_ALERT_THRESHOLD
                if alert:
                    repeatedly_unreachable.append(ref)
                unreachable_count += 1
                updated_sources[ref] = entry.model_copy(
                    update={
                        "consecutive_failures": failures,
                        "last_checked": checked_date,
                        "last_status": "unreachable",
                    }
                )
                items.append(
                    SourceDiffItem(
                        statute_ref=ref,
                        jurisdiction_code=entry.jurisdiction_code,
                        source_url=entry.source_url,
                        status="unreachable",
                        old_sha256=entry.sha256,
                        new_sha256=None,
                        consecutive_failures=failures,
                        alert_unreachable=alert,
                        affected_rule_ids=list(entry.rule_ids),
                        downgraded_rule_ids=[],
                        error=err or "Unreachable",
                    )
                )
                continue

            new_hash = fingerprint_text(raw_text)
            saved_path_str: str | None = None
            if save_snapshots:
                saved_path = _save_snapshot(snap_root, entry, raw_text, new_hash, checked_date)
                saved_path_str = str(saved_path)

            statute_doc = pack.statutes.get(ref)
            if _matches_stored_fingerprint(raw_text, entry.sha256, statute_doc):
                unchanged_count += 1
                updated_sources[ref] = entry.model_copy(
                    update={
                        "consecutive_failures": 0,
                        "last_checked": checked_date,
                        "last_status": "unchanged",
                    }
                )
                items.append(
                    SourceDiffItem(
                        statute_ref=ref,
                        jurisdiction_code=entry.jurisdiction_code,
                        source_url=entry.source_url,
                        status="unchanged",
                        old_sha256=entry.sha256,
                        new_sha256=new_hash,
                        consecutive_failures=0,
                        alert_unreachable=False,
                        affected_rule_ids=list(entry.rule_ids),
                        downgraded_rule_ids=[],
                        saved_snapshot_path=saved_path_str,
                    )
                )
            else:
                changed_count += 1
                downgraded_set: set[str] = set()
                if update_files:
                    downgraded_set.update(
                        _downgrade_rules_in_rules_yaml(
                            pack_path,
                            entry.jurisdiction_code,
                            ref,
                            entry.rule_ids,
                        )
                    )
                    downgraded_set.update(
                        _downgrade_rules_in_verification_yaml(
                            verification_path,
                            entry.rule_ids,
                            checked_date=checked_date,
                            source_url=entry.source_url,
                        )
                    )
                downgraded = sorted(downgraded_set)
                all_downgraded.extend(downgraded)
                updated_sources[ref] = entry.model_copy(
                    update={
                        "sha256": new_hash,
                        "date_fetched": checked_date,
                        "consecutive_failures": 0,
                        "last_checked": checked_date,
                        "last_status": "changed",
                    }
                )
                items.append(
                    SourceDiffItem(
                        statute_ref=ref,
                        jurisdiction_code=entry.jurisdiction_code,
                        source_url=entry.source_url,
                        status="changed",
                        old_sha256=entry.sha256,
                        new_sha256=new_hash,
                        consecutive_failures=0,
                        alert_unreachable=False,
                        affected_rule_ids=list(entry.rule_ids),
                        downgraded_rule_ids=downgraded,
                        saved_snapshot_path=saved_path_str,
                    )
                )
    finally:
        if owns_client:
            active_client.close()

    if update_files:
        save_source_register(reg_file, SourceRegister(sources=updated_sources))

    report = SourcesCheckReport(
        checked_at=checked_at,
        pack_path=str(pack_path),
        total_sources=len(items),
        unchanged=unchanged_count,
        changed=changed_count,
        unreachable=unreachable_count,
        downgraded_rules=sorted(set(all_downgraded)),
        repeatedly_unreachable=sorted(repeatedly_unreachable),
        items=items,
    )

    out_report = report_path or (pack_path / "sources-report.json")
    out_report.parent.mkdir(parents=True, exist_ok=True)
    out_report.write_text(
        json.dumps(report.model_dump(mode="json"), indent=2) + "\n",
        encoding="utf-8",
    )
    return report
