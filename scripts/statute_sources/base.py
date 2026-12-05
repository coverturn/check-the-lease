"""Base interfaces and polite robots.txt guard for per-state statute collectors."""

from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date
from pathlib import Path
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

import httpx
from pydantic import BaseModel

USER_AGENT = (
    "CheckTheLeaseStatuteCollector/2.0 (+https://github.com/coverturn/check-the-lease)"
)


class StatuteTarget(BaseModel):
    """One official statutory section to fetch for a jurisdiction."""

    statute_ref: str
    citation: str
    source_url: str


class MissingCitation(BaseModel):
    """A rule citation that could not be fetched from the official source."""

    rule_id: str
    citation: str
    reason: str


class FetchedStatute(BaseModel):
    """Verbatim statute text fetched from an official government website."""

    statute_ref: str
    citation: str
    source_url: str
    date_fetched: date
    text: str


class RobotsGuard:
    """Caches and enforces robots.txt rules per origin before fetching."""

    def __init__(self, user_agent: str = USER_AGENT) -> None:
        self.user_agent = user_agent
        self._parsers: dict[str, tuple[RobotFileParser | None, str | None]] = {}

    def check(self, url: str, client: httpx.Client) -> tuple[bool, str | None]:
        """Return (allowed, refusal_reason) for fetching ``url`` with our user agent."""
        parsed = urlparse(url)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        if origin not in self._parsers:
            robots_url = f"{origin}/robots.txt"
            parser = RobotFileParser()
            try:
                response = client.get(
                    robots_url,
                    headers={"User-Agent": self.user_agent, "Accept": "text/plain, */*;q=0.1"},
                )
                if response.status_code == 200:
                    parser.parse(response.text.splitlines())
                    self._parsers[origin] = (parser, None)
                elif response.status_code in (404, 410):
                    self._parsers[origin] = (None, None)
                else:
                    reason = (
                        f"Official site refused robots.txt check with HTTP {response.status_code} "
                        f"on {parsed.netloc}"
                    )
                    self._parsers[origin] = (None, reason)
            except httpx.HTTPError as exc:
                reason = f"Could not fetch robots.txt on {parsed.netloc}: {type(exc).__name__}"
                self._parsers[origin] = (None, reason)

        cached_parser, fetch_error = self._parsers[origin]
        if fetch_error is not None:
            return False, fetch_error
        if cached_parser is None:
            return True, None
        if not cached_parser.can_fetch(self.user_agent, url):
            return False, f"Disallowed by robots.txt on {parsed.netloc}"
        return True, None

    def is_allowed(self, url: str, client: httpx.Client) -> bool:
        """Return True if robots.txt allows fetching ``url`` with our user agent."""
        allowed, _reason = self.check(url, client)
        return allowed


class StatuteSource(ABC):
    """Per-state interface for parsing citations and fetching official statute text."""

    jurisdiction_code: str
    source_name: str = ""

    def set_cache_dir(self, cache_dir: Path | None) -> None:
        """Optional hook so sources can reuse the collector's on-disk HTTP cache."""
        self._cache_dir = cache_dir

    @abstractmethod
    def parse_rule_citation(
        self, rule_id: str, citation: str | None
    ) -> tuple[list[StatuteTarget], list[MissingCitation]]:
        """Parse a rule's citation string into official targets and unmapped items."""

    @abstractmethod
    def fetch_statute(
        self,
        target: StatuteTarget,
        client: httpx.Client,
        robots: RobotsGuard,
    ) -> tuple[FetchedStatute | None, str | None]:
        """Fetch one statute section politely; return (statute, None) or (None, error_reason)."""
