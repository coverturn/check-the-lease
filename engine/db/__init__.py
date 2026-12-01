"""Database package for PostgreSQL and pgvector storage."""

from engine.db.audit import (
    RuleDiffItem,
    RuleDiffReport,
    diff_rules_against_db,
    format_rule_diff,
    load_current_rules_from_db,
    sha256_rule_text,
)
from engine.db.config import (
    DEFAULT_LOCAL_DATABASE_URL,
    get_database_url,
    require_database_url,
)
from engine.db.connection import connect
from engine.db.coverage import (
    CoverageSummary,
    CoverageTotals,
    PlaceCoverage,
    get_coverage_from_db,
    get_coverage_from_pack,
)
from engine.db.load_pack import LoadPackSummary, load_pack_into_db
from engine.db.migrate import run_migrations
from engine.db.spend import (
    DatabaseSpendTracker,
    InMemorySpendTracker,
    SpendTracker,
    create_spend_tracker,
    get_daily_spend_cap_usd,
)

__all__ = [
    "CoverageSummary",
    "CoverageTotals",
    "DEFAULT_LOCAL_DATABASE_URL",
    "DatabaseSpendTracker",
    "InMemorySpendTracker",
    "LoadPackSummary",
    "PlaceCoverage",
    "RuleDiffItem",
    "RuleDiffReport",
    "SpendTracker",
    "connect",
    "create_spend_tracker",
    "diff_rules_against_db",
    "format_rule_diff",
    "get_coverage_from_db",
    "get_coverage_from_pack",
    "get_daily_spend_cap_usd",
    "get_database_url",
    "load_current_rules_from_db",
    "load_pack_into_db",
    "require_database_url",
    "run_migrations",
    "sha256_rule_text",
]
