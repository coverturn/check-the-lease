"""Reusable polite HTTP helper and statute file I/O for ``scripts/law``.

All network fetching goes through :class:`PoliteHttpClient` so every collector and
integrity check enforces a clear User-Agent, timeout, bounded retries, polite delay,
same-host redirect checks, and ``robots.txt`` compliance — and so tests can inject
an ``httpx.MockTransport`` with zero real network calls.
"""

from __future__ import annotations

import hashlib
import html
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import httpx
import yaml

DEFAULT_USER_AGENT = (
    "CheckTheLeaseLawToolkit/2.0 (+https://github.com/coverturn/check-the-lease)"
)
DEFAULT_TIMEOUT_SECONDS = 30.0
DEFAULT_MAX_RETRIES = 2
MAX_REDIRECTS = 5


@dataclass(frozen=True)
class FetchResult:
    """Result of one polite HTTP GET (text or raw bytes)."""

    url: str
    final_url: str
    status_code: int
    content: bytes
    content_type: str = ""

    @property
    def text(self) -> str:
        return self.content.decode("utf-8", errors="replace")


class PoliteFetchError(Exception):
    """Raised when a polite HTTP fetch is disallowed or fails after retries."""


def _normalized_host(url: str) -> str:
    return (urlparse(url).hostname or "").lower().removeprefix("www.")


def is_same_host(url_a: str, url_b: str, *, allowed_hosts: set[str] | None = None) -> bool:
    """Return True if ``url_b`` stays on the same official host (or explicit allowlist)."""
    parsed = urlparse(url_b)
    if parsed.scheme not in ("http", "https"):
        return False
    ha, hb = _normalized_host(url_a), _normalized_host(url_b)
    if ha and ha == hb:
        return True
    if allowed_hosts:
        norm = {h.lower().removeprefix("www.") for h in allowed_hosts}
        if hb in norm:
            return True
    return False


class PoliteHttpClient:
    """Single polite HTTP helper shared by all ``scripts/law`` collectors and checkers."""

    def __init__(
        self,
        *,
        client: httpx.Client | None = None,
        user_agent: str = DEFAULT_USER_AGENT,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        max_retries: int = DEFAULT_MAX_RETRIES,
        delay_seconds: float = 1.0,
        allowed_hosts: set[str] | None = None,
        sleep_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        self.user_agent = user_agent
        self.timeout = timeout
        self.max_retries = max(0, max_retries)
        self.delay_seconds = max(0.0, delay_seconds)
        self.allowed_hosts = allowed_hosts
        self._sleep = sleep_fn
        self._owns_client = client is None
        self._client = client if client is not None else httpx.Client(timeout=timeout)
        self._robots: dict[str, tuple[RobotFileParser | None, str | None]] = {}
        self._response_cache: dict[str, FetchResult] = {}
        self._request_count = 0

    def close(self) -> None:
        if self._owns_client:
            self._client.close()

    def __enter__(self) -> PoliteHttpClient:
        return self

    def __exit__(self, *_args: object) -> None:
        self.close()

    def _check_robots(self, url: str) -> tuple[bool, str | None]:
        parsed = urlparse(url)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        if origin not in self._robots:
            robots_url = f"{origin}/robots.txt"
            parser = RobotFileParser()
            try:
                resp = self._client.get(
                    robots_url,
                    headers={"User-Agent": self.user_agent, "Accept": "text/plain, */*;q=0.1"},
                    timeout=self.timeout,
                )
                if resp.status_code == 200:
                    parser.parse(resp.text.splitlines())
                    self._robots[origin] = (parser, None)
                elif resp.status_code in (404, 410):
                    self._robots[origin] = (None, None)
                else:
                    self._robots[origin] = (
                        None,
                        f"robots.txt returned HTTP {resp.status_code} on {parsed.netloc}",
                    )
            except httpx.HTTPError as exc:
                self._robots[origin] = (
                    None,
                    f"robots.txt fetch failed on {parsed.netloc}: {type(exc).__name__}",
                )

        cached_parser, err = self._robots[origin]
        if err is not None:
            return False, err
        if cached_parser is None:
            return True, None
        if not cached_parser.can_fetch(self.user_agent, url):
            return False, f"Disallowed by robots.txt on {parsed.netloc}"
        return True, None

    def get(
        self,
        url: str,
        *,
        accept: str = "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1",
        use_cache: bool = True,
    ) -> FetchResult:
        """Fetch ``url`` politely (respecting robots.txt, same-host redirects, and retries)."""
        base_url = url.split("#", 1)[0]
        if use_cache and base_url in self._response_cache:
            return self._response_cache[base_url]

        if self._request_count > 0 and self.delay_seconds > 0:
            self._sleep(self.delay_seconds)

        headers = {"User-Agent": self.user_agent, "Accept": accept}
        last_error = "Unknown fetch error"

        for attempt in range(self.max_retries + 1):
            current_url = base_url
            try:
                for _hop in range(MAX_REDIRECTS + 1):
                    allowed, reason = self._check_robots(current_url)
                    if not allowed:
                        raise PoliteFetchError(reason or "Disallowed by robots.txt")

                    self._request_count += 1
                    resp = self._client.get(
                        current_url,
                        headers=headers,
                        follow_redirects=False,
                        timeout=self.timeout,
                    )
                    if resp.status_code in (301, 302, 303, 307, 308):
                        loc = resp.headers.get("location")
                        if not loc:
                            raise PoliteFetchError(
                                f"Redirect HTTP {resp.status_code} missing Location"
                            )
                        next_url = urljoin(current_url, loc)
                        if not is_same_host(
                            current_url, next_url, allowed_hosts=self.allowed_hosts
                        ):
                            raise PoliteFetchError(
                                f"Refused cross-host redirect to {urlparse(next_url).netloc}"
                            )
                        current_url = next_url
                        continue

                    if resp.status_code == 200:
                        result = FetchResult(
                            url=base_url,
                            final_url=current_url,
                            status_code=200,
                            content=resp.content,
                            content_type=resp.headers.get("content-type", ""),
                        )
                        if use_cache:
                            self._response_cache[base_url] = result
                        return result

                    if resp.status_code in (400, 401, 403, 404, 410):
                        raise PoliteFetchError(
                            f"HTTP {resp.status_code} on {urlparse(current_url).netloc}"
                        )

                    last_error = f"HTTP {resp.status_code} on {urlparse(current_url).netloc}"
                    break
                else:
                    raise PoliteFetchError("Too many redirects")
            except PoliteFetchError:
                raise
            except httpx.HTTPError as exc:
                last_error = f"{type(exc).__name__} on {urlparse(current_url).netloc}"

            if attempt < self.max_retries:
                self._sleep(1.5 * (attempt + 1))

        raise PoliteFetchError(last_error)


class _PlainTextHTMLParser(HTMLParser):
    """Strip scripts, styles, and navigation chrome into paragraph-preserving plain text."""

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
            self._parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in self._SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
        elif self._skip_depth == 0 and t in self._BLOCK_TAGS:
            self._parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0:
            self._parts.append(data)

    def get_text(self) -> str:
        raw = html.unescape("".join(self._parts))
        paragraphs: list[str] = []
        for line in raw.splitlines():
            cleaned = " ".join(line.split())
            if cleaned:
                paragraphs.append(cleaned)
        return "\n\n".join(paragraphs).strip()


def html_to_text(raw: str) -> str:
    """Convert HTML markup to paragraph-separated plain text (passes plain text through)."""
    if not re.search(r"<[a-zA-Z!/][^>]*>", raw):
        lines = [" ".join(line.split()) for line in raw.splitlines()]
        return "\n\n".join(line for line in lines if line).strip()
    parser = _PlainTextHTMLParser()
    parser.feed(raw)
    parser.close()
    return parser.get_text()


def sha256_text(text: str) -> str:
    """Return hex SHA-256 of UTF-8 encoded text."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def write_statute_file(
    out_path: Path,
    *,
    citation: str,
    source_url: str,
    text: str,
    collected_by: str,
    date_fetched: date | None = None,
    effective: str | None = None,
) -> Path:
    """Write a statute Markdown file with standard YAML front matter and SHA-256 hash."""
    clean_body = text.strip()
    fetched = (date_fetched or datetime.now(UTC).date()).isoformat()
    meta: dict[str, Any] = {
        "citation": citation,
        "source_url": source_url,
        "date_fetched": fetched,
        "sha256": sha256_text(clean_body),
        "collected_by": collected_by,
    }
    if effective:
        meta["effective"] = effective
    front = yaml.safe_dump(meta, allow_unicode=True, sort_keys=False).strip()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(f"---\n{front}\n---\n\n{clean_body}\n", encoding="utf-8")
    return out_path


def read_statute_file(path: Path) -> tuple[dict[str, Any], str]:
    """Read a statute Markdown file and return ``(front_matter_dict, body_text)``."""
    raw = path.read_text(encoding="utf-8")
    if not raw.startswith("---"):
        raise ValueError(f"Statute file {path} is missing YAML front matter")
    parts = raw.split("---", 2)
    if len(parts) < 3:
        raise ValueError(f"Statute file {path} has unterminated YAML front matter")
    meta = yaml.safe_load(parts[1])
    if not isinstance(meta, dict):
        raise ValueError(f"Statute file {path} front matter must be a YAML mapping")
    return meta, parts[2].strip()
