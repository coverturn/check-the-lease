"""Registry of per-state official statute collectors."""

from __future__ import annotations

from scripts.statute_sources.base import (
    USER_AGENT,
    FetchedStatute,
    MissingCitation,
    RobotsGuard,
    StatuteSource,
    StatuteTarget,
)
from scripts.statute_sources.ca import CaliforniaStatuteSource
from scripts.statute_sources.fl import FloridaStatuteSource
from scripts.statute_sources.tx import TexasStatuteSource
from scripts.statute_sources.va import VirginiaStatuteSource
from scripts.statute_sources.wa import WashingtonStatuteSource

SOURCES: dict[str, type[StatuteSource]] = {
    "CA": CaliforniaStatuteSource,
    "FL": FloridaStatuteSource,
    "TX": TexasStatuteSource,
    "VA": VirginiaStatuteSource,
    "WA": WashingtonStatuteSource,
}


def get_source(jurisdiction: str) -> StatuteSource:
    """Return the StatuteSource implementation for a jurisdiction code."""
    code = jurisdiction.strip().upper()
    if code not in SOURCES:
        supported = ", ".join(sorted(SOURCES))
        raise ValueError(
            f"No official statute source implemented for '{code}' (supported: {supported})"
        )
    return SOURCES[code]()


__all__ = [
    "CaliforniaStatuteSource",
    "FetchedStatute",
    "MissingCitation",
    "RobotsGuard",
    "SOURCES",
    "StatuteSource",
    "StatuteTarget",
    "USER_AGENT",
    "get_source",
]
