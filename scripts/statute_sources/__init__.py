"""Registry of per-state official statute collectors."""

from __future__ import annotations

from scripts.statute_sources.al import AlabamaStatuteSource
from scripts.statute_sources.az import ArizonaStatuteSource
from scripts.statute_sources.base import (
    USER_AGENT,
    FetchedStatute,
    MissingCitation,
    RobotsGuard,
    StatuteSource,
    StatuteTarget,
)
from scripts.statute_sources.ca import CaliforniaStatuteSource
from scripts.statute_sources.dc import DistrictOfColumbiaStatuteSource
from scripts.statute_sources.fl import FloridaStatuteSource
from scripts.statute_sources.ks import KansasStatuteSource
from scripts.statute_sources.md import MarylandStatuteSource
from scripts.statute_sources.mn import MinnesotaStatuteSource
from scripts.statute_sources.mo import MissouriStatuteSource
from scripts.statute_sources.nd import NorthDakotaStatuteSource
from scripts.statute_sources.sc import SouthCarolinaStatuteSource
from scripts.statute_sources.tx import TexasStatuteSource
from scripts.statute_sources.va import VirginiaStatuteSource
from scripts.statute_sources.vt import VermontStatuteSource
from scripts.statute_sources.wa import WashingtonStatuteSource

SOURCES: dict[str, type[StatuteSource]] = {
    "AL": AlabamaStatuteSource,
    "AZ": ArizonaStatuteSource,
    "CA": CaliforniaStatuteSource,
    "DC": DistrictOfColumbiaStatuteSource,
    "FL": FloridaStatuteSource,
    "KS": KansasStatuteSource,
    "MD": MarylandStatuteSource,
    "MN": MinnesotaStatuteSource,
    "MO": MissouriStatuteSource,
    "ND": NorthDakotaStatuteSource,
    "SC": SouthCarolinaStatuteSource,
    "TX": TexasStatuteSource,
    "VA": VirginiaStatuteSource,
    "VT": VermontStatuteSource,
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
    "AlabamaStatuteSource",
    "ArizonaStatuteSource",
    "CaliforniaStatuteSource",
    "DistrictOfColumbiaStatuteSource",
    "FetchedStatute",
    "FloridaStatuteSource",
    "KansasStatuteSource",
    "MarylandStatuteSource",
    "MinnesotaStatuteSource",
    "MissingCitation",
    "MissouriStatuteSource",
    "NorthDakotaStatuteSource",
    "RobotsGuard",
    "SOURCES",
    "SouthCarolinaStatuteSource",
    "StatuteSource",
    "StatuteTarget",
    "TexasStatuteSource",
    "USER_AGENT",
    "VermontStatuteSource",
    "VirginiaStatuteSource",
    "WashingtonStatuteSource",
    "get_source",
]
