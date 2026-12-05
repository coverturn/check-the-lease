"""Grounding checks for model citations and verbatim quotes.

Ported function-for-function from ``worker/citations.ts`` with identical
behaviour. Nothing leaves the pipeline until citations have been verified
against the pack's rule set and quotes have been verified against the document
text itself.
"""

from __future__ import annotations

import copy
import re
from collections.abc import Sequence
from typing import Any

from pydantic import BaseModel

from engine.packs.schema import Pack, Rule

MIN_QUOTE_LENGTH = 12
MIN_PASSAGE_LENGTH = 6

_TYPOGRAPHIC_DASHES = re.compile(r"[\u2010-\u2015]")
_SECTION_SIGN_SPACE = re.compile(r"\u00a7\s*")
_BRACKETS = re.compile(r"[()\[\]]")
_WHITESPACE = re.compile(r"\s+")
_TRAILING_PUNCT = re.compile(r"[.,;:]+$")
_DOUBLE_SECTION = re.compile(r"^(.*?)\u00a7\s*\u00a7\s*(.+)$")
_CITATION_SPLIT = re.compile(r"\s*;\s*|\s+and\s+")
_SUBSECTION_TOKEN = re.compile(r"^[a-z0-9]{1,3}$")
_SINGLE_SMART_QUOTES = re.compile(r"[\u2018\u2019]")
_DOUBLE_SMART_QUOTES = re.compile(r"[\u201c\u201d]")
_ELLIPSIS_SPLIT = re.compile(r"\u2026|\.{3,}")
_OUTER_QUOTES = re.compile(r"^[\"']+|[\"']+$")


class GroundingReport(BaseModel):
    """Counts of citations and quotes kept or removed by grounding."""

    citations_kept: int = 0
    citations_removed: int = 0
    quotes_kept: int = 0
    quotes_removed: int = 0


def normalise_citation(citation: str) -> str:
    """Collapse formatting differences a model introduces when repeating a citation."""
    result = citation.lower()
    result = _TYPOGRAPHIC_DASHES.sub("-", result)
    result = _SECTION_SIGN_SPACE.sub("\u00a7 ", result)
    result = _BRACKETS.sub(" ", result)
    result = _WHITESPACE.sub(" ", result)
    result = _TRAILING_PUNCT.sub("", result)
    return result.strip()


def citation_forms(citation: str) -> list[str]:
    """Return every normalised form of a dataset citation a model may repeat.

    Dataset citations join multiple statutes with ``;`` and list sections with
    ``§§ a, b, c``; each individual statute/section is indexed alongside the
    full string.
    """
    forms: dict[str, None] = {normalise_citation(citation): None}
    for part in citation.split(";"):
        single = normalise_citation(part)
        if not single:
            continue
        forms[single] = None
        match = _DOUBLE_SECTION.match(single)
        if match:
            prefix, sections = match.group(1), match.group(2)
            for section in sections.split(","):
                trimmed = section.strip()
                if trimmed:
                    forms[normalise_citation(f"{prefix}\u00a7 {trimmed}")] = None
    return list(forms.keys())


def known_citations_from_rules(rules: Sequence[Rule]) -> set[str]:
    """Build the set of normalised citation forms from an explicit list of rules."""
    known: set[str] = set()
    for rule in rules:
        if not rule.citation:
            continue
        for form in citation_forms(rule.citation):
            known.add(form)
    return known


def known_citations(state: str | None, pack: Pack) -> set[str]:
    """Every statute citation on file for a jurisdiction, normalised.

    Under ``CONFIRMED_ONLY=true``, only confirmed active rules contribute citations so
    citations belonging solely to unconfirmed or retired rules cannot pass output guards.
    """
    from engine.retrieval.factory import is_confirmed_only

    rules = pack.active_rules_for(state)
    if is_confirmed_only():
        rules = [r for r in rules if r.is_confirmed]
    return known_citations_from_rules(rules)


def _matches_known(normalised: str, known: set[str]) -> bool:
    """True when normalised matches a known citation or adds only subsection tokens."""
    if normalised in known:
        return True
    for candidate in known:
        if not normalised.startswith(f"{candidate} "):
            continue
        rest = normalised[len(candidate) :].strip().split(" ")
        if all(_SUBSECTION_TOKEN.match(token) for token in rest):
            return True
    return False


def is_known_citation(citation: str, known: set[str]) -> bool:
    """True when every statute the model cited is on file in ``known``."""
    whole = normalise_citation(citation)
    if not whole:
        return False
    if _matches_known(whole, known):
        return True
    parts = [
        normalise_citation(part)
        for part in _CITATION_SPLIT.split(whole)
        if normalise_citation(part)
    ]
    return len(parts) > 1 and all(_matches_known(part, known) for part in parts)


def _normalise_text(text: str) -> str:
    """Normalise case, smart quotes, typographic dashes, and whitespace for quote matching."""
    result = text.lower()
    result = _SINGLE_SMART_QUOTES.sub("'", result)
    result = _DOUBLE_SMART_QUOTES.sub('"', result)
    result = _TYPOGRAPHIC_DASHES.sub("-", result)
    result = _WHITESPACE.sub(" ", result)
    return result.strip()


MAX_ELLIPSIS_GAP_CHARS = 2_000


def quote_appears_in_lease(quote: str, lease_text: str) -> bool:
    """True when the quote appears in the document text.

    Ignores case, whitespace, and smart punctuation. Passages joined with an
    ellipsis (``...`` or ``…``) must appear in ascending document order with
    at most ``MAX_ELLIPSIS_GAP_CHARS`` between consecutive passages (audit
    finding 13, stricter than version 1).
    """
    haystack = _normalise_text(lease_text)
    passages: list[str] = []
    for raw_passage in _ELLIPSIS_SPLIT.split(quote):
        cleaned = _OUTER_QUOTES.sub("", _normalise_text(raw_passage)).strip()
        if cleaned:
            passages.append(cleaned)
    if not passages:
        return False
    if len(" ".join(passages)) < MIN_QUOTE_LENGTH:
        return False
    if any(len(passage) < MIN_PASSAGE_LENGTH for passage in passages):
        return False

    first = passages[0]
    start_search = 0
    while True:
        first_pos = haystack.find(first, start_search)
        if first_pos < 0:
            return False
        prev_end = first_pos + len(first)
        matched_all = True
        for passage in passages[1:]:
            window_end = min(len(haystack), prev_end + MAX_ELLIPSIS_GAP_CHARS + len(passage))
            next_pos = haystack.find(passage, prev_end, window_end)
            if next_pos < 0 or (next_pos - prev_end) > MAX_ELLIPSIS_GAP_CHARS:
                matched_all = False
                break
            prev_end = next_pos + len(passage)
        if matched_all:
            return True
        start_search = first_pos + 1


def ground_analysis(
    analysis: dict[str, Any],
    state: str | None,
    lease_text: str,
    pack: Pack,
) -> tuple[dict[str, Any], GroundingReport]:
    """Return a copy of ``analysis`` with unverified citations and quotes removed.

    Matches ``worker/citations.ts`` ``groundAnalysis`` behaviour exactly: empty
    strings are removed without being counted as removals, and the input dict
    is never mutated.
    """
    known = known_citations(state, pack)
    report = GroundingReport()

    def check_quote(item: dict[str, Any]) -> dict[str, Any]:
        copied = copy.deepcopy(item)
        if "original_quote" not in copied or copied["original_quote"] is None:
            return copied
        quote = copied["original_quote"]
        if quote.strip() == "":
            copied.pop("original_quote", None)
            return copied
        if quote_appears_in_lease(quote, lease_text):
            report.quotes_kept += 1
            return copied
        report.quotes_removed += 1
        copied.pop("original_quote", None)
        return copied

    grounded = copy.deepcopy(analysis)

    potential_issues: list[dict[str, Any]] = []
    for issue in grounded.get("potential_issues", []):
        checked = check_quote(issue)
        if "citation" in checked and checked["citation"] is not None:
            citation = checked["citation"]
            if citation.strip() == "":
                checked.pop("citation", None)
            elif is_known_citation(citation, known):
                report.citations_kept += 1
            else:
                report.citations_removed += 1
                checked.pop("citation", None)
        potential_issues.append(checked)

    key_terms = [check_quote(term) for term in grounded.get("key_terms", [])]

    grounded["potential_issues"] = potential_issues
    grounded["key_terms"] = key_terms
    return grounded, report
