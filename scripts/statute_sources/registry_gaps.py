"""Honest official-source gap records for jurisdictions without fetchable static official text.

Every entry below was probed directly against its official state or territory
legislature / code publisher website. No commercial aggregators are used and no
statute text is ever invented.
"""

from __future__ import annotations

from scripts.statute_sources.base import StatuteSource
from scripts.statute_sources.html_source import UnfetchableJurisdictionSource

# Mapping: code -> (official_source_label, observed_empirical_reason)
OFFICIAL_SOURCE_GAPS: dict[str, tuple[str, str]] = {
    "AL": (
        "Alabama Legislature ALISON (alison.legislature.state.al.us)",
        "Official ALISON portal renders via client-side SPA with no static HTML/bulk endpoint",
    ),
    "AR": (
        "Arkansas General Assembly (arkleg.state.ar.us)",
        "Official code is hosted on external licensed Lexis portal; no static statute HTML",
    ),
    "AS": (
        "American Samoa Bar Association (new.asbar.org)",
        "Official portal lacks section-level URLs; half of rules cite common law",
    ),
    "CO": (
        "Colorado General Assembly (leg.colorado.gov)",
        "Official site returned HTTP 202 anti-bot challenge to polite automated collector",
    ),
    "CT": (
        "Connecticut General Assembly (cga.ct.gov)",
        "Official legislature host failed connection (ConnectError) during polite fetch",
    ),
    "DE": (
        "Delaware General Assembly (delcode.delaware.gov)",
        "Official site returned HTTP 403 to automated collector User-Agent",
    ),
    "GA": (
        "Georgia General Assembly (legis.ga.gov)",
        "Official O.C.G.A. text is hosted on LexisNexis behind license/WAF; no static HTML",
    ),
    "GU": (
        "Compiler of Laws of Guam (guamcourts.org)",
        "Official Compiler of Laws host failed connection (ConnectError) during polite fetch",
    ),
    "HI": (
        "Hawaii State Legislature (capitol.hawaii.gov)",
        "Official site returned HTTP 403 to automated collector User-Agent",
    ),
    "IA": (
        "Iowa Legislature (legis.iowa.gov)",
        "Official site returned HTTP 500 on statute PDF/HTML endpoints",
    ),
    "ID": (
        "Idaho Legislature (legislature.idaho.gov)",
        "Official legislature host timed out (ConnectTimeout) during polite fetch",
    ),
    "IL": (
        "Illinois General Assembly (ilga.gov)",
        "Official legislature host timed out (ConnectTimeout) during polite fetch",
    ),
    "IN": (
        "Indiana General Assembly (iga.in.gov)",
        "Official portal renders via client-side SPA without static section HTML",
    ),
    "KY": (
        "Kentucky Legislative Research Commission (apps.legislature.ky.gov)",
        "Official portal uses opaque internal numeric IDs per PDF rather than section numbers",
    ),
    "LA": (
        "Louisiana State Legislature (legis.la.gov)",
        "Official portal uses opaque internal document IDs rather than article numbers",
    ),
    "MA": (
        "Massachusetts General Court (malegislature.gov)",
        "Official legislature host timed out (ConnectTimeout) during polite fetch",
    ),
    "ME": (
        "Maine Legislature (legislature.maine.gov)",
        "Official legislature host timed out (ConnectTimeout) during polite fetch",
    ),
    "MI": (
        "Michigan Legislature (legislature.mi.gov)",
        "Official legislature host failed connection (ConnectError) during polite fetch",
    ),
    "MP": (
        "CNMI Law Revision Commission (cnmilaw.org)",
        "Official portal has no section-level HTML URLs; most rules cite CNMI common law/rules",
    ),
    "MS": (
        "Mississippi Legislature (legislature.ms.gov)",
        "Official Mississippi Code is hosted on external Lexis portal; no static HTML",
    ),
    "MT": (
        "Montana Legislature (archive.legmt.gov)",
        "Official MCA URLs require chapter+part+section lookup without uniform section mapping",
    ),
    "NC": (
        "North Carolina General Assembly (ncleg.gov)",
        "Official site returned HTTP 403 to automated collector User-Agent",
    ),
    "NE": (
        "Nebraska Legislature (nebraskalegislature.gov)",
        "Official legislature host timed out (ConnectTimeout) during polite fetch",
    ),
    "NH": (
        "New Hampshire General Court (gencourt.state.nh.us)",
        "Official site returned HTTP 403 to automated collector User-Agent",
    ),
    "NJ": (
        "New Jersey Legislature (lis.njleg.state.nj.us)",
        "Official legislature gateway timed out (ConnectTimeout) during polite fetch",
    ),
    "NM": (
        "New Mexico Compilation Commission (nmonesource.com)",
        "Official portal renders statute text via client-side JavaScript app",
    ),
    "NV": (
        "Nevada Legislature (leg.state.nv.us)",
        "Official site returned HTTP 403 to automated collector User-Agent",
    ),
    "NY": (
        "New York State Senate (nysenate.gov / legislation.nysenate.gov)",
        "Web portal returned HTTP 403; official Open Legislation API requires an API key",
    ),
    "OH": (
        "Ohio Legislative Service Commission (codes.ohio.gov)",
        "Official site timed out (ConnectTimeout) during polite fetch",
    ),
    "OK": (
        "Oklahoma State Courts Network (oscn.net)",
        "Official portal timed out (ConnectTimeout) and uses opaque CiteID numbers",
    ),
    "OR": (
        "Oregon Legislative Assembly (oregonlegislature.gov)",
        "Official legislature host timed out (ConnectTimeout) during polite fetch",
    ),
    "PA": (
        "Pennsylvania General Assembly (palegis.us / legis.state.pa.us)",
        "Official site returned HTTP 500 on unconsolidated Landlord & Tenant Act endpoints",
    ),
    "PR": (
        "Puerto Rico OGP Biblioteca Virtual (bvirtualogp.pr.gov)",
        "Official territory portal timed out (ConnectTimeout) during polite fetch",
    ),
    "RI": (
        "Rhode Island General Assembly (webserver.rilegislature.gov)",
        "Official legislature host timed out (ConnectTimeout) during polite fetch",
    ),
    "SD": (
        "South Dakota Legislature (sdlegislature.gov)",
        "Official portal renders via client-side SPA without static section HTML",
    ),
    "TN": (
        "Tennessee General Assembly (capitol.tn.gov)",
        "Official Tennessee Code is hosted via Lexis portal; capitol.tn.gov failed connection",
    ),
    "TX": (
        "Texas Legislative Council (statutes.capitol.texas.gov)",
        "Official portal migrated to client-side Angular SPA; static paths return SPA shell",
    ),
    "UT": (
        "Utah State Legislature (le.utah.gov)",
        "Official xcode endpoints require versioned query tokens and returned empty stub pages",
    ),
    "VI": (
        "Legislature of the Virgin Islands (legvi.org)",
        "Official territory site returned HTTP 403 to automated collector User-Agent",
    ),
    "WI": (
        "Wisconsin Legislature (docs.legis.wisconsin.gov)",
        "Official legislature host timed out (ConnectTimeout) during polite fetch",
    ),
    "WV": (
        "West Virginia Legislature (code.wvlegislature.gov)",
        "Official legislature host timed out (ConnectTimeout) during polite fetch",
    ),
}


def make_gap_source(code: str) -> StatuteSource:
    """Create an UnfetchableJurisdictionSource for a documented gap jurisdiction."""
    source_name, reason = OFFICIAL_SOURCE_GAPS[code]
    return UnfetchableJurisdictionSource(code=code, source_name=source_name, reason=reason)
