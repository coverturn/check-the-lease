"""Coverage totals computed from PostgreSQL (or an in-memory pack offline).

All counts returned by ``GET /v1/coverage`` and ``coverage.json`` come from live
stored records rather than hard-coded constants.
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from engine.db.connection import connect
from engine.packs.schema import REVIEW_DUE_WINDOW_DAYS, STALE_CHECK_DAYS, Pack


class ReviewDueRule(BaseModel):
    """Active rule whose ``review_by`` date is within 60 days or already past."""

    id: str
    place: str
    review_by: str
    review_reason: str | None = None
    overdue: bool = False


class PlaceCoverage(BaseModel):
    """Per-jurisdiction coverage counts and latest confirmed check date."""

    code: str
    name: str
    total_rules: int = 0
    active_rules: int = 0
    confirmed: int = 0
    not_confirmed: int = 0
    retired: int = 0
    verified: int = 0
    corrected: int = 0
    unverified: int = 0
    superseded: int = 0
    due_for_recheck: int = 0
    last_checked: str | None = None

    def to_export_dict(self) -> dict[str, Any]:
        """Compact per-place object written into ``coverage.json``."""
        return {
            "code": self.code,
            "name": self.name,
            "confirmed": self.confirmed,
            "not_confirmed": self.not_confirmed,
            "retired": self.retired,
            "last_checked": self.last_checked,
        }


class CoverageTotals(BaseModel):
    """Aggregate coverage counters across all jurisdictions in a pack."""

    places_with_confirmed_rules: int = 0
    total_rules: int = 0
    active_rules: int = 0
    confirmed: int = 0
    not_confirmed: int = 0
    retired: int = 0
    verified: int = 0
    corrected: int = 0
    unverified: int = 0
    superseded: int = 0
    due_for_recheck: int = 0


class CoverageSummary(BaseModel):
    """Complete coverage payload returned by ``GET /v1/coverage`` and ``coverage.json``."""

    pack_id: str
    pack_version: str
    source: Literal["database", "pack"]
    jurisdiction_count: int
    places_with_confirmed_rules: int
    confirmed: int
    not_confirmed: int
    retired: int
    totals: CoverageTotals
    places: list[PlaceCoverage] = Field(default_factory=list)
    review_due: list[ReviewDueRule] = Field(default_factory=list)

    def to_api_payload(self) -> dict[str, Any]:
        """Serialize to the ``GET /v1/coverage`` JSON shape (preserving existing keys)."""
        place_dicts = [p.model_dump(mode="json") for p in self.places]
        return {
            "pack_id": self.pack_id,
            "pack_version": self.pack_version,
            "source": self.source,
            "jurisdiction_count": self.jurisdiction_count,
            "places_with_confirmed_rules": self.places_with_confirmed_rules,
            "confirmed": self.confirmed,
            "not_confirmed": self.not_confirmed,
            "retired": self.retired,
            "totals": self.totals.model_dump(mode="json"),
            "places": place_dicts,
            "jurisdictions": place_dicts,
            "review_due": [r.model_dump(mode="json") for r in self.review_due],
        }

    def to_export_payload(self) -> dict[str, Any]:
        """Serialize to the compact front-end ``coverage.json`` payload."""
        return {
            "pack_id": self.pack_id,
            "pack_version": self.pack_version,
            "source": self.source,
            "places_with_confirmed_rules": self.places_with_confirmed_rules,
            "confirmed": self.confirmed,
            "not_confirmed": self.not_confirmed,
            "retired": self.retired,
            "totals": {
                "places_with_confirmed_rules": self.places_with_confirmed_rules,
                "confirmed": self.confirmed,
                "not_confirmed": self.not_confirmed,
                "retired": self.retired,
                "total_rules": self.totals.total_rules,
                "active_rules": self.totals.active_rules,
            },
            "places": [p.to_export_dict() for p in self.places],
            "review_due": [r.model_dump(mode="json") for r in self.review_due],
        }


def _parse_iso_date(raw: object) -> date | None:
    if raw is None:
        return None
    if isinstance(raw, date):
        return raw
    text = str(raw).strip()
    if not text:
        return None
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def _build_summary(
    *,
    pack_id: str,
    pack_version: str,
    source: Literal["database", "pack"],
    places: list[PlaceCoverage],
    review_due: list[ReviewDueRule] | None = None,
) -> CoverageSummary:
    totals = CoverageTotals(
        places_with_confirmed_rules=sum(1 for p in places if p.confirmed > 0),
        total_rules=sum(p.total_rules for p in places),
        active_rules=sum(p.active_rules for p in places),
        confirmed=sum(p.confirmed for p in places),
        not_confirmed=sum(p.not_confirmed for p in places),
        retired=sum(p.retired for p in places),
        verified=sum(p.verified for p in places),
        corrected=sum(p.corrected for p in places),
        unverified=sum(p.unverified for p in places),
        superseded=sum(p.superseded for p in places),
        due_for_recheck=sum(p.due_for_recheck for p in places),
    )
    sorted_due = sorted(
        review_due or [],
        key=lambda item: (item.review_by, item.place, item.id),
    )
    return CoverageSummary(
        pack_id=pack_id,
        pack_version=pack_version,
        source=source,
        jurisdiction_count=len(places),
        places_with_confirmed_rules=totals.places_with_confirmed_rules,
        confirmed=totals.confirmed,
        not_confirmed=totals.not_confirmed,
        retired=totals.retired,
        totals=totals,
        places=places,
        review_due=sorted_due,
    )


def get_coverage_from_db(
    database_url: str | None = None,
    *,
    pack_id: str | None = None,
    today: date | None = None,
) -> CoverageSummary:
    """Compute coverage totals strictly from PostgreSQL tables (no pack files read)."""
    ref_date = today if today is not None else datetime.now(UTC).date()
    with connect(database_url, register_pgvector=False) as conn:
        with conn.cursor() as cur:
            if pack_id:
                cur.execute(
                    """
                    SELECT pack_id, pack_version
                    FROM pack_metadata
                    WHERE pack_id = %s
                    LIMIT 1
                    """,
                    (pack_id,),
                )
            else:
                cur.execute(
                    """
                    SELECT pack_id, pack_version
                    FROM pack_metadata
                    ORDER BY loaded_at DESC
                    LIMIT 1
                    """
                )
            meta_row = cur.fetchone()
            if meta_row is None:
                return _build_summary(
                    pack_id=pack_id or "",
                    pack_version="",
                    source="database",
                    places=[],
                )
            resolved_pack_id = str(meta_row[0])
            pack_version = str(meta_row[1])

            cur.execute(
                """
                SELECT code, name
                FROM jurisdictions
                WHERE pack_id = %s
                ORDER BY code
                """,
                (resolved_pack_id,),
            )
            jurisdiction_rows = cur.fetchall()

            cur.execute(
                """
                SELECT jurisdiction_code, status, verification_status, last_checked, checked_on,
                       id, review_by, review_reason
                FROM rules
                WHERE pack_id = %s
                """,
                (resolved_pack_id,),
            )
            active_rows = cur.fetchall()

            cur.execute(
                """
                SELECT jurisdiction_code, verification_status
                FROM retired_rules
                WHERE pack_id = %s
                """,
                (resolved_pack_id,),
            )
            retired_rows = cur.fetchall()

    stats_by_code: dict[str, dict[str, Any]] = {}
    for code, name in jurisdiction_rows:
        stats_by_code[str(code)] = {
            "name": str(name),
            "confirmed": 0,
            "not_confirmed": 0,
            "retired": 0,
            "verified": 0,
            "corrected": 0,
            "unverified": 0,
            "superseded": 0,
            "due_for_recheck": 0,
            "checked_dates": [],
        }

    review_due: list[ReviewDueRule] = []
    for active_row in active_rows:
        j_code, status, v_status, last_checked_raw, checked_on_raw = active_row[:5]
        code = str(j_code)
        entry = stats_by_code.setdefault(
            code,
            {
                "name": code,
                "confirmed": 0,
                "not_confirmed": 0,
                "retired": 0,
                "verified": 0,
                "corrected": 0,
                "unverified": 0,
                "superseded": 0,
                "due_for_recheck": 0,
                "checked_dates": [],
            },
        )
        status_str = str(status or "not_confirmed")
        v_str = str(v_status or "unverified")
        if v_str == "verified":
            entry["verified"] += 1
        elif v_str == "corrected":
            entry["corrected"] += 1
        elif v_str == "superseded":
            entry["superseded"] += 1
        else:
            entry["unverified"] += 1

        is_confirmed = status_str == "confirmed" or v_str in ("verified", "corrected")
        if is_confirmed:
            entry["confirmed"] += 1
            eff_date = _parse_iso_date(last_checked_raw) or _parse_iso_date(checked_on_raw)
            if eff_date is not None:
                entry["checked_dates"].append(eff_date)
                if (ref_date - eff_date).days > STALE_CHECK_DAYS:
                    entry["due_for_recheck"] += 1
        else:
            entry["not_confirmed"] += 1

        if len(active_row) >= 8:
            rule_id_raw, review_by_raw, review_reason_raw = active_row[5:8]
            rev_date = _parse_iso_date(review_by_raw)
            if rev_date is not None and (rev_date - ref_date).days <= REVIEW_DUE_WINDOW_DAYS:
                review_due.append(
                    ReviewDueRule(
                        id=str(rule_id_raw),
                        place=code,
                        review_by=rev_date.isoformat(),
                        review_reason=(
                            str(review_reason_raw) if review_reason_raw is not None else None
                        ),
                        overdue=rev_date < ref_date,
                    )
                )

    for j_code, v_status in retired_rows:
        code = str(j_code)
        entry = stats_by_code.setdefault(
            code,
            {
                "name": code,
                "confirmed": 0,
                "not_confirmed": 0,
                "retired": 0,
                "verified": 0,
                "corrected": 0,
                "unverified": 0,
                "superseded": 0,
                "due_for_recheck": 0,
                "checked_dates": [],
            },
        )
        entry["retired"] += 1
        v_str = str(v_status or "superseded")
        if v_str == "superseded":
            entry["superseded"] += 1
        elif v_str == "verified":
            entry["verified"] += 1
        elif v_str == "corrected":
            entry["corrected"] += 1
        else:
            entry["unverified"] += 1

    places: list[PlaceCoverage] = []
    for code in sorted(stats_by_code):
        entry = stats_by_code[code]
        active_count = entry["confirmed"] + entry["not_confirmed"]
        total_count = active_count + entry["retired"]
        dates: list[date] = entry["checked_dates"]
        places.append(
            PlaceCoverage(
                code=code,
                name=entry["name"],
                total_rules=total_count,
                active_rules=active_count,
                confirmed=entry["confirmed"],
                not_confirmed=entry["not_confirmed"],
                retired=entry["retired"],
                verified=entry["verified"],
                corrected=entry["corrected"],
                unverified=entry["unverified"],
                superseded=entry["superseded"],
                due_for_recheck=entry["due_for_recheck"],
                last_checked=max(dates).isoformat() if dates else None,
            )
        )

    return _build_summary(
        pack_id=resolved_pack_id,
        pack_version=pack_version,
        source="database",
        places=places,
        review_due=review_due,
    )


def get_coverage_from_pack(pack: Pack, *, today: date | None = None) -> CoverageSummary:
    """Compute the same coverage summary from an in-memory ``Pack`` when no DB is configured."""
    ref_date = today if today is not None else datetime.now(UTC).date()
    places: list[PlaceCoverage] = []
    review_due: list[ReviewDueRule] = []
    for code in sorted(pack.config.jurisdictions):
        rules = pack.rules.get(code, [])
        confirmed = sum(1 for r in rules if r.is_confirmed)
        retired_count = sum(1 for r in rules if r.is_inactive)
        not_confirmed = len(rules) - confirmed - retired_count
        verified = sum(1 for r in rules if r.verification.status == "verified")
        corrected = sum(1 for r in rules if r.verification.status == "corrected")
        unverified = sum(1 for r in rules if r.verification.status == "unverified")
        superseded = sum(1 for r in rules if r.verification.status == "superseded")
        active_count = sum(1 for r in rules if not r.is_inactive)
        due_for_recheck = sum(1 for r in rules if r.is_stale(today=ref_date))
        checked_dates = [
            r.effective_last_checked
            for r in rules
            if r.is_confirmed and r.effective_last_checked is not None
        ]
        last_checked = max(checked_dates).isoformat() if checked_dates else None
        for r in rules:
            if r.is_review_due(today=ref_date) and r.review_by is not None:
                review_due.append(
                    ReviewDueRule(
                        id=r.id,
                        place=code,
                        review_by=r.review_by.isoformat(),
                        review_reason=r.review_reason,
                        overdue=r.review_by < ref_date,
                    )
                )

        places.append(
            PlaceCoverage(
                code=code,
                name=pack.jurisdiction_name(code),
                total_rules=len(rules),
                active_rules=active_count,
                confirmed=confirmed,
                not_confirmed=not_confirmed,
                retired=retired_count,
                verified=verified,
                corrected=corrected,
                unverified=unverified,
                superseded=superseded,
                due_for_recheck=due_for_recheck,
                last_checked=last_checked,
            )
        )

    return _build_summary(
        pack_id=pack.config.id,
        pack_version=pack.version_tag(),
        source="pack",
        places=places,
        review_due=review_due,
    )
