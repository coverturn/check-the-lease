"""Registry of per-state official statute collectors across all 56 jurisdictions."""

from __future__ import annotations

from scripts.statute_sources.ak import AlaskaStatuteSource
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
from scripts.statute_sources.registry_gaps import OFFICIAL_SOURCE_GAPS, make_gap_source
from scripts.statute_sources.sc import SouthCarolinaStatuteSource
from scripts.statute_sources.tx import TexasStatuteSource
from scripts.statute_sources.va import VirginiaStatuteSource
from scripts.statute_sources.vt import VermontStatuteSource
from scripts.statute_sources.wa import WashingtonStatuteSource
from scripts.statute_sources.wy import WyomingStatuteSource

SOURCES: dict[str, type[StatuteSource]] = {
    "AK": AlaskaStatuteSource,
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
    "WY": WyomingStatuteSource,
}


def get_source(jurisdiction: str) -> StatuteSource:
    """Return the StatuteSource implementation for any of the 56 jurisdictions."""
    code = jurisdiction.strip().upper()
    if code in SOURCES:
        return SOURCES[code]()
    if code in OFFICIAL_SOURCE_GAPS:
        return make_gap_source(code)
    supported = ", ".join(sorted(set(SOURCES) | set(OFFICIAL_SOURCE_GAPS)))
    raise ValueError(
        f"No official statute source implemented for '{code}' (supported: {supported})"
    )


__all__ = [
    "AlaskaStatuteSource",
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
    "OFFICIAL_SOURCE_GAPS",
    "RobotsGuard",
    "SOURCES",
    "SouthCarolinaStatuteSource",
    "StatuteSource",
    "StatuteTarget",
    "USER_AGENT",
    "VermontStatuteSource",
    "VirginiaStatuteSource",
    "WashingtonStatuteSource",
    "WyomingStatuteSource",
    "get_source",
]
