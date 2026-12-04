"""Fetch official statute texts for a jurisdiction and save them into a rule pack.

Example:
    python scripts/collect_statutes.py --jurisdiction CA
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

import httpx
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.statute_sources import (  # noqa: E402
    USER_AGENT,
    FetchedStatute,
    MissingCitation,
    RobotsGuard,
    StatuteSource,
    StatuteTarget,
    get_source,
)


def _render_statute_markdown(statute: FetchedStatute) -> str:
    """Render a fetched statute as markdown with YAML front matter, SHA-256 hash, and text."""
    digest = hashlib.sha256(statute.text.encode("utf-8")).hexdigest()
    front_matter = yaml.safe_dump(
        {
            "citation": statute.citation,
            "source_url": statute.source_url,
            "date_fetched": statute.date_fetched.isoformat(),
            "sha256": digest,
        },
        allow_unicode=True,
        sort_keys=False,
    ).strip()
    return f"---\n{front_matter}\n---\n\n{statute.text}\n"


def _write_missing_csv(csv_path: Path, missing: list[MissingCitation]) -> None:
    """Write unfetched or non-statutory citations to review/statutes-missing.csv."""
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["rule_id", "citation", "reason"])
        for item in missing:
            writer.writerow([item.rule_id, item.citation, item.reason])


def update_coverage_report(
    pack_path: Path,
    *,
    jurisdiction: str,
    citations_total: int,
    found_count: int,
    not_found_count: int,
    source_label: str,
) -> Path:
    """Record per-jurisdiction statute coverage in coverage.json and statutes/COVERAGE.md."""
    statutes_root = pack_path / "statutes"
    statutes_root.mkdir(parents=True, exist_ok=True)
    state_path = statutes_root / "coverage.json"
    entries: dict[str, dict[str, Any]] = {}
    if state_path.is_file():
        try:
            loaded = json.loads(state_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                entries = loaded
        except Exception:
            entries = {}

    entries[jurisdiction] = {
        "jurisdiction": jurisdiction,
        "citations": citations_total,
        "found": found_count,
        "not_found": not_found_count,
        "source": source_label,
    }
    state_path.write_text(json.dumps(entries, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    lines = [
        "# Statute Text Coverage",
        "",
        "| Jurisdiction | Citations | Found | Not found | Source |",
        "|---|---:|---:|---:|---|",
    ]
    total_cit = 0
    total_found = 0
    total_missing = 0
    for code in sorted(entries):
        row = entries[code]
        cit = int(row.get("citations", 0))
        fnd = int(row.get("found", 0))
        nf = int(row.get("not_found", 0))
        src = str(row.get("source", ""))
        total_cit += cit
        total_found += fnd
        total_missing += nf
        lines.append(f"| {code} | {cit} | {fnd} | {nf} | {src} |")

    lines.append(
        f"| **Total ({len(entries)})** | **{total_cit}** | **{total_found}** | "
        f"**{total_missing}** | |"
    )
    coverage_md = statutes_root / "COVERAGE.md"
    coverage_md.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return coverage_md


def collect_statutes(
    *,
    jurisdiction: str,
    pack_path: Path = REPO_ROOT / "packs" / "sample",
    review_csv: Path = REPO_ROOT / "review" / "statutes-missing.csv",
    delay_seconds: float = 1.5,
    source: StatuteSource | None = None,
    client: httpx.Client | None = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> tuple[int, int]:
    """Collect official statute text for ``jurisdiction`` into ``pack_path/statutes/``.

    Returns ``(fetched_count, missing_count)``.
    """
    code = jurisdiction.strip().upper()
    active_source = source if source is not None else get_source(code)
    active_source.set_cache_dir(pack_path / ".statute_cache")

    rules_file = pack_path / "rules" / f"{code}.yaml"
    if not rules_file.is_file():
        raise FileNotFoundError(f"Rules file not found: {rules_file}")

    rules_data: list[dict[str, Any]] = yaml.safe_load(rules_file.read_text(encoding="utf-8"))
    if not isinstance(rules_data, list):
        raise ValueError(f"Expected a list of rules in {rules_file}")

    # Parse every rule's citation into unique official targets plus any unmapped citations.
    rule_targets: dict[str, list[StatuteTarget]] = {}
    unique_targets: dict[str, StatuteTarget] = {}
    missing: list[MissingCitation] = []

    for rule in rules_data:
        rule_id = str(rule["id"])
        targets, rule_missing = active_source.parse_rule_citation(rule_id, rule.get("citation"))
        rule_targets[rule_id] = targets
        missing.extend(rule_missing)
        for target in targets:
            unique_targets.setdefault(target.statute_ref, target)

    robots = RobotsGuard(user_agent=USER_AGENT)
    fetched_by_ref: dict[str, FetchedStatute] = {}
    failed_reason_by_ref: dict[str, str] = {}

    headers = {"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"}
    owns_client = client is None
    active_client = (
        client
        if client is not None
        else httpx.Client(headers=headers, timeout=30.0, follow_redirects=True)
    )

    try:
        ordered_refs = list(unique_targets)
        for idx, statute_ref in enumerate(ordered_refs):
            target = unique_targets[statute_ref]
            if idx > 0 and delay_seconds > 0:
                sleep_fn(delay_seconds)
            fetched, error_reason = active_source.fetch_statute(target, active_client, robots)
            if fetched is not None:
                fetched_by_ref[statute_ref] = fetched
            else:
                failed_reason_by_ref[statute_ref] = error_reason or "Unknown fetch error"
    finally:
        if owns_client:
            active_client.close()

    # Save fetched statutes under pack/statutes/<CODE>/<slug>.md.
    statutes_dir = pack_path / "statutes" / code
    statutes_dir.mkdir(parents=True, exist_ok=True)
    for statute_ref, statute in sorted(fetched_by_ref.items()):
        slug = statute_ref.split("/", 1)[1]
        out_path = statutes_dir / f"{slug}.md"
        out_path.write_text(_render_statute_markdown(statute), encoding="utf-8")

    # Fill statute_refs on each rule pointing ONLY to saved files, and record fetch failures.
    for rule in rules_data:
        rule_id = str(rule["id"])
        saved_refs: list[str] = []
        for target in rule_targets.get(rule_id, []):
            if target.statute_ref in fetched_by_ref:
                saved_refs.append(target.statute_ref)
            else:
                missing.append(
                    MissingCitation(
                        rule_id=rule_id,
                        citation=target.citation,
                        reason=failed_reason_by_ref.get(target.statute_ref, "Fetch failed"),
                    )
                )
        rule["statute_refs"] = saved_refs

    rules_file.write_text(
        yaml.safe_dump(rules_data, allow_unicode=True, sort_keys=False, width=100),
        encoding="utf-8",
    )
    _write_missing_csv(review_csv, missing)

    cited_rules = [r for r in rules_data if r.get("citation")]
    found_rules = sum(1 for r in cited_rules if r.get("statute_refs"))
    not_found_rules = len(cited_rules) - found_rules
    source_label = getattr(active_source, "source_name", "") or type(active_source).__name__
    update_coverage_report(
        pack_path,
        jurisdiction=code,
        citations_total=len(cited_rules),
        found_count=found_rules,
        not_found_count=not_found_rules,
        source_label=source_label,
    )

    print(
        f"Collected {len(fetched_by_ref)} statutes for {code} into {statutes_dir}; "
        f"{found_rules}/{len(cited_rules)} cited rules matched; "
        f"{len(missing)} missing/unmapped entries recorded in {review_csv}"
    )
    return len(fetched_by_ref), len(missing)


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for scripts/collect_statutes.py."""
    parser = argparse.ArgumentParser(
        description="Collect official statute texts for a jurisdiction."
    )
    parser.add_argument(
        "--jurisdiction",
        required=True,
        help="Jurisdiction code (currently supported: CA).",
    )
    parser.add_argument(
        "--pack-path",
        type=Path,
        default=REPO_ROOT / "packs" / "sample",
        help="Pack directory to update (default: packs/sample).",
    )
    parser.add_argument(
        "--review-csv",
        type=Path,
        default=REPO_ROOT / "review" / "statutes-missing.csv",
        help="CSV path for unfetched or non-statutory citations.",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=1.5,
        help="Polite pause in seconds between official requests (default: 1.5).",
    )
    args = parser.parse_args(list(argv) if argv is not None else None)

    try:
        collect_statutes(
            jurisdiction=args.jurisdiction,
            pack_path=args.pack_path,
            review_csv=args.review_csv,
            delay_seconds=args.delay,
        )
    except Exception as exc:
        print(f"Statute collection failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
