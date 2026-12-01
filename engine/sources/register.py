"""Plain-code text normaliser, SHA-256 fingerprinter, and source register builder/loader."""

from __future__ import annotations

import hashlib
import html
import re
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

import yaml

from engine.packs.schema import Pack
from engine.sources.schema import SourceEntry, SourceRegister

_HTML_TAG_RE = re.compile(r"<[a-zA-Z!/][^>]*>")


class _MarkupStripper(HTMLParser):
    """Strip HTML tags, scripts, styles, and navigation chrome into plain text."""

    _SKIP_TAGS = {"script", "style", "noscript", "nav", "header", "footer", "svg"}
    _BLOCK_TAGS = {
        "p",
        "div",
        "br",
        "li",
        "tr",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "section",
        "article",
        "blockquote",
        "pre",
    }

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._skip_depth = 0
        self._parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t in self._SKIP_TAGS:
            self._skip_depth += 1
        elif self._skip_depth == 0 and t in self._BLOCK_TAGS:
            self._parts.append(" ")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in self._SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
        elif self._skip_depth == 0 and t in self._BLOCK_TAGS:
            self._parts.append(" ")

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0:
            self._parts.append(data)

    def get_text(self) -> str:
        return "".join(self._parts)


def normalize_source_text(raw: str) -> str:
    """Normalise HTML markup and whitespace so formatting-only edits keep the same hash."""
    text = raw
    if _HTML_TAG_RE.search(text):
        parser = _MarkupStripper()
        parser.feed(text)
        parser.close()
        text = parser.get_text()
    text = html.unescape(text)
    # Normalise curly quotes/dashes and collapse all whitespace runs to a single ASCII space.
    text = (
        text.replace("\u2019", "'")
        .replace("\u2018", "'")
        .replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u2013", "-")
        .replace("\u2014", "-")
        .replace("\u00a0", " ")
    )
    return " ".join(text.split()).strip()


def fingerprint_text(raw: str) -> str:
    """Return the hex SHA-256 fingerprint of normalised source text."""
    return hashlib.sha256(normalize_source_text(raw).encode("utf-8")).hexdigest()


def normalize_statute_ref(jurisdiction_code: str, raw_ref: str) -> str:
    """Normalise either ``prop-92.103.md`` or ``TX/prop-92.103`` to ``TX/prop-92.103``."""
    trimmed = raw_ref.strip()
    code = jurisdiction_code.strip().upper()
    if "/" in trimmed:
        prefix, rest = trimmed.split("/", 1)
        stem = rest[:-3] if rest.endswith(".md") else rest
        return f"{prefix.strip().upper()}/{stem}"
    stem = trimmed[:-3] if trimmed.endswith(".md") else trimmed
    return f"{code}/{stem}"


def _valid_sha256(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = value.strip().lower()
    if len(cleaned) == 64 and all(c in "0123456789abcdef" for c in cleaned):
        return cleaned
    return None


def build_source_register(
    pack: Pack,
    *,
    existing: SourceRegister | None = None,
) -> SourceRegister:
    """Build a ``SourceRegister`` from a pack's statute files (using their sha256 & source_url)."""
    rules_by_ref: dict[str, set[str]] = {}
    for code, rules in pack.rules.items():
        for rule in rules:
            for ref in rule.statute_refs:
                canonical = normalize_statute_ref(code, ref)
                rules_by_ref.setdefault(canonical, set()).add(rule.id)
            for q in rule.quotes:
                canonical = normalize_statute_ref(code, q.file)
                rules_by_ref.setdefault(canonical, set()).add(rule.id)

    sources: dict[str, SourceEntry] = {}
    for statute_ref in sorted(pack.statutes):
        doc = pack.statutes[statute_ref]
        prev = existing.sources.get(statute_ref) if existing is not None else None
        # Prefer the statute file's own front-matter sha256 when present, else fingerprint text.
        stored_sha = _valid_sha256(doc.sha256) or fingerprint_text(doc.text)
        sources[statute_ref] = SourceEntry(
            statute_ref=statute_ref,
            jurisdiction_code=doc.jurisdiction_code,
            citation=doc.citation,
            source_url=doc.source_url,
            sha256=stored_sha,
            date_fetched=doc.date_fetched,
            rule_ids=sorted(rules_by_ref.get(statute_ref, set())),
            consecutive_failures=prev.consecutive_failures if prev is not None else 0,
            last_checked=prev.last_checked if prev is not None else None,
            last_status=prev.last_status if prev is not None else None,
        )
    return SourceRegister(sources=sources)


def load_source_register(path: Path) -> SourceRegister:
    """Load and validate a ``sources.yaml`` register file."""
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"Invalid source register in {path}: expected mapping")
    return SourceRegister.model_validate(data)


def save_source_register(path: Path, register: SourceRegister) -> None:
    """Write a ``SourceRegister`` to ``sources.yaml`` deterministically."""
    payload: dict[str, Any] = {
        "sources": {
            ref: entry.model_dump(mode="json")
            for ref, entry in sorted(register.sources.items())
        }
    }
    header = (
        "# Official statutory source register (plain-code change detection).\n"
        "# Generated by `python -m engine sources build`.\n\n"
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        header + yaml.safe_dump(payload, allow_unicode=True, sort_keys=False, width=120),
        encoding="utf-8",
    )


def find_verified_rules_without_sources(pack: Pack, register: SourceRegister) -> list[str]:
    """Return IDs of confirmed/checked rules that lack any registered source."""
    missing: list[str] = []
    for code, rules in pack.rules.items():
        for rule in rules:
            if not rule.is_confirmed:
                continue
            has_registered_ref = any(
                normalize_statute_ref(code, ref) in register.sources for ref in rule.statute_refs
            )
            if not has_registered_ref:
                missing.append(rule.id)
    return sorted(missing)
