"""HTTP access control, per-IP rate limiting, and request size checks."""

from __future__ import annotations

import hmac
import os
import threading
import time
from collections import deque
from collections.abc import Callable

from fastapi import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

DEFAULT_RATE_LIMIT_MAX_REQUESTS = 20
DEFAULT_SCAN_RATE_LIMIT_MAX_REQUESTS = 5
DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 60.0
DEFAULT_RATE_LIMIT_MAX_TRACKED_CLIENTS = 10_000
DEFAULT_MAX_CONCURRENT_SCANS = 4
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


def get_trusted_client_ip_header() -> str | None:
    """Return the header name the trusted proxy uses for the real client IP, if set."""
    value = os.environ.get("TRUSTED_CLIENT_IP_HEADER", "").strip().lower()
    return value or None


def extract_client_ip(request: Request) -> str:
    """Return the client address used for rate limiting.

    A caller can put anything in the left of X-Forwarded-For, so the leftmost
    entry is never trusted. Order of preference:

    1. The header named by ``TRUSTED_CLIENT_IP_HEADER``. Only the front-end
       proxy holds the engine key, so a header it sets can be believed.
    2. The rightmost X-Forwarded-For entry, which is the address the nearest
       trusted hop (Google's front end on Cloud Run) saw.
    3. The peer address.
    """
    trusted_header = get_trusted_client_ip_header()
    if trusted_header:
        trusted_value = request.headers.get(trusted_header, "").strip()
        if trusted_value:
            return trusted_value[:64]
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        last = forwarded.rsplit(",", 1)[-1].strip()
        if last:
            return last[:64]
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


_TOO_LARGE_BODY = b'{"error":"Request body is too large.","code":"REQUEST_TOO_LARGE"}'


class BodySizeLimitMiddleware:
    """Stop reading a request body once it passes the limit for its path.

    The Content-Length header is checked first, but a caller can leave it out
    or lie, so the bytes are also counted as they arrive. This runs before the
    framework parses a multipart upload, so an oversized body is never spooled
    to memory or disk in full.
    """

    def __init__(self, app: ASGIApp, *, limits: dict[str, int], default_limit: int) -> None:
        self.app = app
        self.limits = limits
        self.default_limit = default_limit

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("method") not in {"POST", "PUT", "PATCH"}:
            await self.app(scope, receive, send)
            return

        limit = self.limits.get(scope.get("path", ""), self.default_limit)
        declared = _declared_content_length(scope)
        if declared is not None and declared > limit:
            await _send_too_large(send)
            return

        state = {"received": 0, "too_large": False, "started": False}

        async def limited_receive() -> Message:
            message = await receive()
            if message["type"] == "http.request":
                state["received"] += len(message.get("body", b""))
                if state["received"] > limit:
                    state["too_large"] = True
                    return {"type": "http.disconnect"}
            return message

        async def guarded_send(message: Message) -> None:
            if state["too_large"]:
                if not state["started"]:
                    state["started"] = True
                    await _send_too_large(send)
                return
            if message["type"] == "http.response.start":
                state["started"] = True
            await send(message)

        try:
            await self.app(scope, limited_receive, guarded_send)
        except Exception:
            if not state["too_large"]:
                raise
        if state["too_large"] and not state["started"]:
            await _send_too_large(send)


def _declared_content_length(scope: Scope) -> int | None:
    for name, value in scope.get("headers", []):
        if name == b"content-length":
            try:
                return int(value.decode("latin-1").strip())
            except ValueError:
                return None
    return None


async def _send_too_large(send: Send) -> None:
    await send(
        {
            "type": "http.response.start",
            "status": 413,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(_TOO_LARGE_BODY)).encode("ascii")),
            ],
        }
    )
    await send({"type": "http.response.body", "body": _TOO_LARGE_BODY})


class IPRateLimiter:
    """Thread-safe sliding-window per-client rate limiter with bounded memory."""

    def __init__(
        self,
        *,
        max_requests: int = DEFAULT_RATE_LIMIT_MAX_REQUESTS,
        window_seconds: float = DEFAULT_RATE_LIMIT_WINDOW_SECONDS,
        max_tracked_clients: int = DEFAULT_RATE_LIMIT_MAX_TRACKED_CLIENTS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.max_tracked_clients = max(1, max_tracked_clients)
        self._clock = clock
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    def allow(self, client_ip: str) -> bool:
        """Record a request for ``client_ip`` and return True if within quota."""
        now = self._clock()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._buckets.get(client_ip)
            if bucket is None:
                if len(self._buckets) >= self.max_tracked_clients:
                    self._evict(cutoff)
                bucket = self._buckets[client_ip] = deque()
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                return False
            bucket.append(now)
            return True

    def tracked_clients(self) -> int:
        """Return how many clients currently hold a bucket."""
        with self._lock:
            return len(self._buckets)

    def _evict(self, cutoff: float) -> None:
        """Drop idle buckets, then the oldest ones, to stay under the client cap.

        Called with the lock held. A flood of made-up addresses can therefore
        never grow memory without limit.
        """
        idle = [ip for ip, bucket in self._buckets.items() if not bucket or bucket[-1] <= cutoff]
        for ip in idle:
            del self._buckets[ip]
        overflow = len(self._buckets) - self.max_tracked_clients + 1
        if overflow > 0:
            oldest = sorted(self._buckets, key=lambda ip: self._buckets[ip][-1])[:overflow]
            for ip in oldest:
                del self._buckets[ip]
