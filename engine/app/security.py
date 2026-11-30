"""HTTP access control, per-IP rate limiting, and request size checks."""

from __future__ import annotations

import hmac
import os
import threading
import time
from collections import deque
from collections.abc import Callable

from fastapi import Request

DEFAULT_RATE_LIMIT_MAX_REQUESTS = 20
DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 60.0
MAX_SCAN_REQUEST_BYTES = 26 * 1024 * 1024  # 25 MB document + multipart overhead
MAX_ASK_REQUEST_BYTES = 256 * 1024  # 256 KB JSON payload


def is_cloud_run() -> bool:
    """Return True when executing inside Google Cloud Run."""
    return bool(os.environ.get("K_SERVICE", "").strip())


def get_engine_shared_key() -> str | None:
    """Return ENGINE_SHARED_KEY from the environment, or None if unset."""
    value = os.environ.get("ENGINE_SHARED_KEY", "").strip()
    return value or None


def get_allowed_origins() -> list[str]:
    """Return explicitly whitelisted CORS origins; empty by default (CORS closed)."""
    raw = os.environ.get("ALLOWED_ORIGINS", "").strip()
    if not raw:
        return []
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def verify_engine_key(
    provided: str | None,
    expected: str | None,
    *,
    fail_closed: bool = False,
) -> bool:
    """Compare X-Engine-Key in constant time.

    When ``expected`` is set, ``provided`` must match in constant time.
    When ``expected`` is None, returns False if ``fail_closed`` (e.g. Cloud Run)
    else True for local development without a configured shared key.
    """
    if expected is None:
        return not fail_closed
    if not provided:
        return False
    return hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8"))


def extract_client_ip(request: Request) -> str:
    """Extract client IP from X-Forwarded-For (leftmost entry) or peer address."""
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        first = forwarded.split(",", 1)[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def content_length_exceeds(request: Request, max_bytes: int) -> bool:
    """Return True when the Content-Length header exceeds ``max_bytes``."""
    raw = request.headers.get("content-length", "").strip()
    if not raw:
        return False
    try:
        return int(raw) > max_bytes
    except ValueError:
        return False


class IPRateLimiter:
    """Thread-safe sliding-window per-IP request rate limiter."""

    def __init__(
        self,
        *,
        max_requests: int = DEFAULT_RATE_LIMIT_MAX_REQUESTS,
        window_seconds: float = DEFAULT_RATE_LIMIT_WINDOW_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._clock = clock
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    def allow(self, client_ip: str) -> bool:
        """Record a request for ``client_ip`` and return True if within quota."""
        now = self._clock()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._buckets.setdefault(client_ip, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                return False
            bucket.append(now)
            return True
