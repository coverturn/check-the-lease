"""Polite, cached, same-host-checked HTTP helpers for official statute collectors.

Enforces:
- Single-request-at-a-time polite fetching with a real User-Agent
- robots.txt compliance via RobotsGuard
- Strict same-host redirect validation (prevents off-origin redirects)
- Maximum of 2 retries on transient errors
- On-disk response cache so re-runs never re-hit official servers
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import time
from collections.abc import Callable
from datetime import UTC, datetime
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse

import httpx

from scripts.statute_sources.base import USER_AGENT, RobotsGuard

MAX_RETRIES = 2
MAX_REDIRECTS = 5


def _normalized_host(url: str) -> str:
    """Return lowercase hostname without leading 'www.' for same-site comparison."""
    host = (urlparse(url).hostname or "").lower()
    if host.startswith("www."):
        return host[4:]
    return host


def is_same_host_redirect(
    original_url: str,
    target_url: str,
    *,
    allowed_hosts: set[str] | None = None,
) -> bool:
    """Return True if ``target_url`` stays on the same official host (or explicit allowlist)."""
    parsed = urlparse(target_url)
    if parsed.scheme not in ("http", "https"):
        return False
    orig_host = _normalized_host(original_url)
    next_host = _normalized_host(target_url)
    if orig_host and orig_host == next_host:
        return True
    if allowed_hosts:
        norm_allowed = {h.lower().removeprefix("www.") for h in allowed_hosts}
        if next_host in norm_allowed:
            return True
    return False


class DiskHttpCache:
    """Simple JSON-on-disk cache keyed by SHA-256 of the request URL."""

    def __init__(self, cache_dir: Path | None) -> None:
        self.cache_dir = cache_dir

    def _path_for(self, url: str) -> Path | None:
        if self.cache_dir is None:
            return None
        digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
        return self.cache_dir / f"{digest}.json"

    def get(self, url: str) -> tuple[str, str] | None:
        """Return cached ``(final_url, text)`` if present on disk, else ``None``."""
        path = self._path_for(url)
        if path is None or not path.is_file():
            return None
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            final_url = str(payload.get("final_url") or url)
            text = str(payload["text"])
            return final_url, text
        except Exception:
            return None

    def put(self, url: str, final_url: str, text: str) -> None:
        """Persist a successful response body to disk."""
        path = self._path_for(url)
        if path is None:
            return
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "url": url,
            "final_url": final_url,
            "fetched_at": datetime.now(UTC).isoformat(),
            "text": text,
        }
        path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")


def polite_get(
    url: str,
    client: httpx.Client,
    robots: RobotsGuard,
    *,
    cache: DiskHttpCache | None = None,
    allowed_hosts: set[str] | None = None,
    max_retries: int = MAX_RETRIES,
    sleep_fn: Callable[[float], None] = time.sleep,
    extra_headers: dict[str, str] | None = None,
) -> tuple[str | None, str, str | None]:
    """Fetch ``url`` politely with cache, robots.txt, same-host redirects, and <=2 retries.

    Returns ``(text, final_url, error_reason)``. On success ``error_reason`` is ``None``.
    """
    if cache is not None:
        cached = cache.get(url)
        if cached is not None:
            final_url, cached_text = cached
            return cached_text, final_url, None

    retries = min(max_retries, MAX_RETRIES)
    headers = {"User-Agent": USER_AGENT}
    if extra_headers:
        headers.update(extra_headers)

    last_error = "Unknown fetch error"
    for attempt in range(retries + 1):
        current_url = url
        try:
            for _hop in range(MAX_REDIRECTS + 1):
                allowed, reason = robots.check(current_url, client)
                if not allowed:
                    return None, current_url, reason or "Disallowed by robots.txt"

                response = client.get(current_url, headers=headers, follow_redirects=False)
                if response.status_code in (301, 302, 303, 307, 308):
                    location = response.headers.get("location")
                    if not location:
                        return (
                            None,
                            current_url,
                            f"Redirect HTTP {response.status_code} missing Location",
                        )
                    next_url = urljoin(current_url, location)
                    if not is_same_host_redirect(
                        current_url, next_url, allowed_hosts=allowed_hosts
                    ):
                        return (
                            None,
                            current_url,
                            f"Refused cross-host redirect from {urlparse(current_url).netloc} "
                            f"to {urlparse(next_url).netloc}",
                        )
                    current_url = next_url
                    continue

                if response.status_code == 200:
                    text = response.text
                    if cache is not None:
                        cache.put(url, current_url, text)
                    return text, current_url, None

                if response.status_code in (403, 404, 410):
                    host = urlparse(current_url).netloc
                    return None, current_url, f"HTTP {response.status_code} on {host}"

                last_error = f"HTTP {response.status_code} on {urlparse(current_url).netloc}"
                break
            else:
                return None, current_url, "Too many redirects"
        except httpx.HTTPError as exc:
            last_error = f"{type(exc).__name__} on {urlparse(current_url).netloc}"

        if attempt < retries:
            sleep_fn(1.5 * (attempt + 1))

    return None, url, last_error


class _PlainTextHTMLParser(HTMLParser):
    """Strip navigation/scripts/styles and convert official statute HTML to clean text."""

    _SKIP_TAGS = {"script", "style", "noscript", "nav", "header", "footer", "svg"}
    _BLOCK_TAGS = {
        "p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6",
        "section", "article", "blockquote", "dt", "dd", "pre",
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
        lines = [" ".join(line.split()) for line in raw.splitlines()]
        cleaned = "\n".join(line for line in lines if line)
        return re.sub(r"\n{3,}", "\n\n", cleaned).strip()


def html_to_plain_text(markup: str) -> str:
    """Convert official statute HTML into clean readable plain text."""
    parser = _PlainTextHTMLParser()
    parser.feed(markup)
    parser.close()
    return parser.get_text()


def sha256_text(text: str) -> str:
    """Return the hex SHA-256 digest of UTF-8 encoded text."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()
