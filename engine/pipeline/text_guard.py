"""Checks on free text written by the model before it reaches a reader.

The structured ``citation`` field is tied to a retrieved rule in code. Free text
(titles, explanations, the summary, questions, Ask answers) is not, so a model can
still write an invented statute or a phrase that reads as legal advice. This module
removes any sentence that does either. It never rewrites text: a sentence is kept
whole or dropped whole, so nothing here can put new words in the model's mouth.
"""

from __future__ import annotations

import re

# Phrases that turn legal information into legal advice. Matched case-insensitively.
BANNED_PHRASES: tuple[str, ...] = (
    # English
    "you should",
    "you must",
    "this is illegal",
    "i recommend",
    "sue your landlord",
    "you are entitled to",
    # Spanish
    "debes demandar",
    "debe demandar",
    "deberías demandar",
    "deberias demandar",
    "demanda a tu propietario",
    "demanda a tu arrendador",
    "demanda al propietario",
    "demanda al arrendador",
    "esto es ilegal",
    "te recomiendo",
    "le recomiendo",
    "tienes derecho a demandar",
    "tiene derecho a demandar",
    "no pagues la renta",
    "no pague la renta",
    "deja de pagar la renta",
    "debe exigir",
    "debes exigir",
)

_SENTENCE_END = re.compile(r"[.!?]+(?=\s)")
# A full stop after one of these is part of a citation or name, not the end of a sentence.
_ABBREVIATIONS = frozenset(
    "cal civ proc app stat rev ann gen bus prof supp cons comp v vs sec art ch tit "
    "e.g i.e u.s inc ltd mr ms mrs dr no".split()
)
# A full stop followed by one of these words is inside a citation such as "Ind. Code".
_CITATION_CONTINUATIONS = frozenset(
    "Code Civ Rev Stat Gen Ann Comp Cons Laws Admin Prop Real Penal Bus Health Gov Lab "
    "Fam Prob Rptr App Supp Proc".split()
)
_SECTION = re.compile(r"§+\s*([0-9][0-9A-Za-z.\-]*)")
_CODE_NUMBER = re.compile(r"\bCode\s+(?:section\s+|sec\.\s*)?([0-9][0-9.\-]*)", re.IGNORECASE)
_BILL = re.compile(r"\b(AB|SB|HB|HR)\s*-?\s*([0-9]+)\b")
_CASE = re.compile(r"\b[A-Z][\w.&']+\s+v\.\s+[A-Z][\w.&']+")
_REPORTER = re.compile(r"\b[0-9]+\s+(?:U\.S\.C\.|C\.F\.R\.|Cal\.\s*App\.|F\.\s*[23]d|U\.S\.)")


def _known_section_numbers(known_citations: set[str]) -> set[str]:
    """Every section number that appears in the citations on file."""
    numbers: set[str] = set()
    for citation in known_citations:
        for match in re.finditer(r"[0-9][0-9a-z.\-]*", citation):
            numbers.add(match.group(0).rstrip(".-"))
    return numbers


def _has_unlisted_citation(sentence: str, known_citations: set[str]) -> bool:
    """True when the sentence names a statute, bill or case that is not on file."""
    known_text = " | ".join(sorted(known_citations))
    known_numbers = _known_section_numbers(known_citations)

    for pattern in (_SECTION, _CODE_NUMBER):
        for match in pattern.finditer(sentence):
            number = match.group(1).rstrip(".-").lower()
            if number not in known_numbers:
                return True

    for match in _BILL.finditer(sentence):
        if f"{match.group(1).lower()} {match.group(2)}" not in known_text:
            return True

    for match in _CASE.finditer(sentence):
        if re.sub(r"\s+", " ", match.group(0)).lower() not in known_text:
            return True

    return bool(_REPORTER.search(sentence)) and not known_citations


def split_sentences(text: str) -> list[str]:
    """Split text into sentences without breaking legal citations or case names apart."""
    sentences: list[str] = []
    start = 0
    for match in _SENTENCE_END.finditer(text):
        if match.group(0) == ".":
            before = text[start : match.start()].split()
            previous = before[-1].lstrip("(\"'").lower() if before else ""
            following = text[match.end() :].split(maxsplit=1)
            next_word = following[0].rstrip(".,;:") if following else ""
            if (
                len(previous) == 1
                or previous in _ABBREVIATIONS
                or next_word in _CITATION_CONTINUATIONS
                or next_word[:1] == "§"
                or next_word[:1].islower()
                or next_word[:1].isdigit()
            ):
                continue
        sentences.append(text[start : match.end()].strip())
        start = match.end()
    tail = text[start:].strip()
    if tail:
        sentences.append(tail)
    return [sentence for sentence in sentences if sentence]


def clean_free_text(text: str, known_citations: set[str]) -> tuple[str, int]:
    """Drop sentences with a banned phrase or an unlisted citation.

    ``known_citations`` is the normalised set for the jurisdiction (see
    ``engine.pipeline.citations.known_citations``). Returns the cleaned text and the
    number of sentences removed. The result may be empty.
    """
    stripped = text.strip()
    if not stripped:
        return "", 0

    kept: list[str] = []
    removed = 0
    for sentence in split_sentences(stripped):
        lowered = sentence.lower()
        if any(phrase in lowered for phrase in BANNED_PHRASES):
            removed += 1
            continue
        if _has_unlisted_citation(sentence, known_citations):
            removed += 1
            continue
        kept.append(sentence)
    return " ".join(kept).strip(), removed
