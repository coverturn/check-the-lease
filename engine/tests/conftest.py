"""Shared pytest fixtures for engine tests."""

from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def _clear_database_url_for_non_db_tests(
    request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Clear ambient DATABASE_URL for any test not marked ``db``."""
    if request.node.get_closest_marker("db") is None:
        monkeypatch.delenv("DATABASE_URL", raising=False)
