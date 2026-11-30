"""Daily model spending tracker backed by PostgreSQL (with an in-memory double for tests)."""

from __future__ import annotations

import os
import threading
from abc import ABC, abstractmethod

from engine.db.config import get_database_url
from engine.db.connection import connect


def get_daily_spend_cap_usd() -> float | None:
    """Read DAILY_SPEND_CAP_USD from the environment, returning None if unset."""
    raw = os.environ.get("DAILY_SPEND_CAP_USD", "").strip()
    if not raw:
        return None
    try:
        cap = float(raw)
    except ValueError:
        return None
    return cap if cap > 0 else 0.0


class SpendTracker(ABC):
    """Tracks daily UTC USD spend across model calls without storing document text."""

    @abstractmethod
    def get_today_spend_usd(self) -> float:
        """Return total USD recorded today (UTC)."""

    @abstractmethod
    def record_usage(
        self,
        *,
        route: str,
        model: str | None,
        prompt_tokens: int,
        completion_tokens: int,
        cost_usd: float,
    ) -> None:
        """Record token counts and cost for one completed request."""

    def is_cap_reached(self, cap_usd: float | None) -> bool:
        """Return True when a positive daily cap is set and today's spend meets or exceeds it."""
        if cap_usd is None:
            return False
        return self.get_today_spend_usd() >= cap_usd


class DatabaseSpendTracker(SpendTracker):
    """Stores and sums daily model spend in the PostgreSQL ``model_spend`` table."""

    def __init__(self, database_url: str | None = None) -> None:
        self._database_url = database_url

    def get_today_spend_usd(self) -> float:
        with connect(self._database_url, register_pgvector=False) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT COALESCE(SUM(cost_usd), 0.0)
                    FROM model_spend
                    WHERE created_at >= DATE_TRUNC('day', NOW() AT TIME ZONE 'UTC')
                    """
                )
                row = cur.fetchone()
                return float(str(row[0])) if row and row[0] is not None else 0.0

    def record_usage(
        self,
        *,
        route: str,
        model: str | None,
        prompt_tokens: int,
        completion_tokens: int,
        cost_usd: float,
    ) -> None:
        with connect(self._database_url, register_pgvector=False) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO model_spend (
                        route, model, prompt_tokens, completion_tokens, cost_usd
                    )
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (route, model, prompt_tokens, completion_tokens, cost_usd),
                )
            conn.commit()


class InMemorySpendTracker(SpendTracker):
    """Thread-safe in-memory spend tracker for offline unit tests."""

    def __init__(self, initial_spend_usd: float = 0.0) -> None:
        self._lock = threading.Lock()
        self._spend = initial_spend_usd
        self.records: list[dict[str, object]] = []

    def get_today_spend_usd(self) -> float:
        with self._lock:
            return self._spend

    def record_usage(
        self,
        *,
        route: str,
        model: str | None,
        prompt_tokens: int,
        completion_tokens: int,
        cost_usd: float,
    ) -> None:
        with self._lock:
            self._spend += max(0.0, cost_usd)
            self.records.append(
                {
                    "route": route,
                    "model": model,
                    "prompt_tokens": prompt_tokens,
                    "completion_tokens": completion_tokens,
                    "cost_usd": cost_usd,
                }
            )


def create_spend_tracker(database_url: str | None = None) -> SpendTracker | None:
    """Return a DatabaseSpendTracker when a database URL is configured, else None."""
    url = database_url if database_url is not None else get_database_url()
    if url:
        return DatabaseSpendTracker(url)
    return None
