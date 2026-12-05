#!/usr/bin/env bash
# Local end-to-end preview runner for audited rules (no cloud, throwaway local DB).
#
# Creates a temporary local PostgreSQL database, stages a temporary pack directory
# (never modifying packs/audited or packs/full), runs `rules import-dir` with the
# supplied approver and date (failing loudly on any refused rule), loads the rules
# into the throwaway DB, exports schema-validated per-place JSON + coverage.json
# into <out_dir>, prints coverage totals, and drops the throwaway DB on exit.
#
# Usage:
#   scripts/audited_preview.sh <out_dir> <approved_by> <approved_on> [audited_dir]
#   scripts/audited_preview.sh --out-dir <dir> --approved-by <name> --approved-on <YYYY-MM-DD> \
#       [--audited-dir packs/audited] [--approval-stage provisional|final] [--base-db-url <URL>]

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR=""
APPROVED_BY=""
APPROVED_ON=""
AUDITED_DIR="${AUDITED_DIR:-$REPO_ROOT/packs/audited}"
APPROVAL_STAGE="${APPROVAL_STAGE:-provisional}"
BASE_DB_URL="${BASE_DATABASE_URL:-${DATABASE_URL:-}}"
KEEP_DB="false"

usage() {
  cat >&2 <<'EOF'
Usage:
  scripts/audited_preview.sh <out_dir> <approved_by> <approved_on> [audited_dir]
  scripts/audited_preview.sh --out-dir <dir> --approved-by <name> --approved-on <YYYY-MM-DD> \
      [--audited-dir <dir>] [--approval-stage provisional|final] [--base-db-url <URL>] [--keep-db]
EOF
  exit 2
}

POSITIONAL=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --out-dir)
      OUT_DIR="${2:-}"; shift 2 ;;
    --approved-by)
      APPROVED_BY="${2:-}"; shift 2 ;;
    --approved-on)
      APPROVED_ON="${2:-}"; shift 2 ;;
    --audited-dir)
      AUDITED_DIR="${2:-}"; shift 2 ;;
    --approval-stage)
      APPROVAL_STAGE="${2:-}"; shift 2 ;;
    --base-db-url)
      BASE_DB_URL="${2:-}"; shift 2 ;;
    --keep-db)
      KEEP_DB="true"; shift ;;
    -h|--help)
      usage ;;
    -*)
      echo "Error: unknown option '$1'" >&2
      usage ;;
    *)
      POSITIONAL+=("$1"); shift ;;
  esac
done

if [[ ${#POSITIONAL[@]} -ge 1 && -z "$OUT_DIR" ]]; then OUT_DIR="${POSITIONAL[0]}"; fi
if [[ ${#POSITIONAL[@]} -ge 2 && -z "$APPROVED_BY" ]]; then APPROVED_BY="${POSITIONAL[1]}"; fi
if [[ ${#POSITIONAL[@]} -ge 3 && -z "$APPROVED_ON" ]]; then APPROVED_ON="${POSITIONAL[2]}"; fi
if [[ ${#POSITIONAL[@]} -ge 4 ]]; then AUDITED_DIR="${POSITIONAL[3]}"; fi

if [[ -z "$OUT_DIR" || -z "$APPROVED_BY" || -z "$APPROVED_ON" ]]; then
  echo "Error: out_dir, approved_by, and approved_on are all required." >&2
  usage
fi

if [[ ! -d "$AUDITED_DIR" ]]; then
  echo "Error: audited rules directory not found: $AUDITED_DIR" >&2
  exit 1
fi

if [[ -n "${PYTHON_BIN:-}" ]]; then
  PYTHON="$PYTHON_BIN"
elif [[ -x "$REPO_ROOT/.venv/bin/python" ]]; then
  PYTHON="$REPO_ROOT/.venv/bin/python"
else
  PYTHON="python3"
fi

TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/ctl-audited-preview.XXXXXX")"
TMP_PACK="$TMP_ROOT/pack"
TMP_APPROVALS="$TMP_ROOT/approvals.yaml"
THROWAWAY_DB_NAME="ctl_audited_preview_$(date +%Y%m%d%H%M%S)_$$"
ADMIN_DB_URL=""
THROWAWAY_DB_URL=""

cleanup() {
  local exit_code=$?
  if [[ "$KEEP_DB" != "true" && -n "$ADMIN_DB_URL" && -n "$THROWAWAY_DB_NAME" ]]; then
    "$PYTHON" - "$ADMIN_DB_URL" "$THROWAWAY_DB_NAME" <<'PY' 2>/dev/null || true
import sys
import psycopg
from psycopg import sql

admin_url, db_name = sys.argv[1], sys.argv[2]
with psycopg.connect(admin_url, autocommit=True) as conn:
    with conn.cursor() as cur:
        cur.execute(
            sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(db_name))
        )
PY
  fi
  rm -rf "$TMP_ROOT"
  exit "$exit_code"
}
trap cleanup EXIT

# 1) Create throwaway local PostgreSQL database (never touches production/cloud or main local DB).
DB_URLS="$("$PYTHON" - "$BASE_DB_URL" "$THROWAWAY_DB_NAME" <<'PY'
import sys
from urllib.parse import urlparse, urlunparse
import psycopg
from psycopg import sql

base_url, db_name = sys.argv[1].strip(), sys.argv[2]
candidates: list[str] = []
if base_url:
    parsed = urlparse(base_url)
    admin = urlunparse(parsed._replace(path="/postgres"))
    candidates.append(admin)
else:
    candidates.extend([
        "postgresql://ctl:ctl@127.0.0.1:5432/postgres",
        "postgresql://ctl@127.0.0.1:5432/postgres",
    ])

last_err: Exception | None = None
for admin_url in candidates:
    try:
        with psycopg.connect(admin_url, autocommit=True) as conn:
            with conn.cursor() as cur:
                cur.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(db_name)))
        parsed = urlparse(admin_url)
        throwaway_url = urlunparse(parsed._replace(path=f"/{db_name}"))
        print(admin_url)
        print(throwaway_url)
        sys.exit(0)
    except Exception as exc:
        last_err = exc

print(
    f"Error: could not create throwaway local PostgreSQL database '{db_name}': {last_err}",
    file=sys.stderr,
)
sys.exit(1)
PY
)"

ADMIN_DB_URL="$(printf '%s\n' "$DB_URLS" | sed -n '1p')"
THROWAWAY_DB_URL="$(printf '%s\n' "$DB_URLS" | sed -n '2p')"

echo "Created throwaway local database: $THROWAWAY_DB_NAME"

# 2) Run SQL migrations on the throwaway database.
(cd "$REPO_ROOT" && "$PYTHON" -m engine db migrate --database-url "$THROWAWAY_DB_URL")

# 3) Stage a temporary pack directory and per-place approvals map (packs/audited is read-only).
"$PYTHON" - "$REPO_ROOT" "$AUDITED_DIR" "$TMP_PACK" "$TMP_APPROVALS" "$APPROVED_BY" "$APPROVED_ON" <<'PY'
import re
import shutil
import sys
from pathlib import Path
import yaml

repo_root = Path(sys.argv[1])
audited_dir = Path(sys.argv[2])
tmp_pack = Path(sys.argv[3])
tmp_approvals = Path(sys.argv[4])
approved_by = sys.argv[5]
approved_on = sys.argv[6]

US_NAMES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California",
    "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia",
    "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois",
    "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana",
    "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota",
    "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada",
    "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York",
    "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon",
    "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota",
    "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia",
    "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
    "AS": "American Samoa", "GU": "Guam", "MP": "Northern Mariana Islands",
    "PR": "Puerto Rico", "VI": "U.S. Virgin Islands",
}

place_re = re.compile(r"^[A-Za-z][A-Za-z0-9]{1,3}$")
flat_re = re.compile(r"^([A-Za-z][A-Za-z0-9]{1,3})-final-rules\.yaml$")
places: set[str] = set()
for entry in sorted(audited_dir.iterdir()):
    if entry.is_dir() and place_re.match(entry.name) and (entry / "final-rules.yaml").is_file():
        places.add(entry.name.upper())
    elif entry.is_file():
        m = flat_re.match(entry.name)
        if m:
            places.add(m.group(1).upper())

if not places:
    print(f"Error: no audited final-rules.yaml files found in {audited_dir}", file=sys.stderr)
    sys.exit(1)

sample_dir = repo_root / "packs" / "sample"
shutil.copytree(sample_dir / "prompts", tmp_pack / "prompts")
(tmp_pack / "rules").mkdir(parents=True, exist_ok=True)

manifest = yaml.safe_load((sample_dir / "pack.yaml").read_text(encoding="utf-8"))
manifest["jurisdictions"] = {code: US_NAMES.get(code, code) for code in sorted(places)}
(tmp_pack / "pack.yaml").write_text(
    yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8"
)

approvals: dict[str, dict[str, str]] = {}
for code in sorted(places):
    (tmp_pack / "rules" / f"{code}.yaml").write_text("[]\n", encoding="utf-8")
    approvals[code] = {"approved_by": approved_by, "approved_on": approved_on}

tmp_approvals.write_text(yaml.safe_dump(approvals, sort_keys=False), encoding="utf-8")
PY

# 4) Run rules import-dir on packs/audited (fails loudly on ANY refused rule).
(
  cd "$REPO_ROOT"
  "$PYTHON" -m engine rules import-dir "$AUDITED_DIR" \
    --pack-path "$TMP_PACK" \
    --approvals "$TMP_APPROVALS" \
    --approval-stage "$APPROVAL_STAGE" \
    --database-url "$THROWAWAY_DB_URL"
)

# 5) Load the imported pack into the throwaway local database.
(
  cd "$REPO_ROOT"
  "$PYTHON" -m engine db load-pack \
    --pack-path "$TMP_PACK" \
    --database-url "$THROWAWAY_DB_URL" \
    --hash-embed
)

# 6) Export per-place JSON + DB-computed coverage.json (validated against docs/schemas/).
mkdir -p "$OUT_DIR"
(
  cd "$REPO_ROOT"
  "$PYTHON" -m engine rules export \
    --place ALL \
    --pack-path "$TMP_PACK" \
    --out-dir "$OUT_DIR" \
    --database-url "$THROWAWAY_DB_URL" \
    --require-db
)

# 7) Print coverage totals from coverage.json.
"$PYTHON" - "$OUT_DIR/coverage.json" <<'PY'
import json
import sys
from pathlib import Path

cov = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
print("")
print("=== Audited Preview Coverage Totals ===")
print(f"Source:                      {cov['source']}")
print(f"Places with confirmed rules: {cov['places_with_confirmed_rules']}")
print(f"Confirmed rules:             {cov['confirmed']}")
print(f"Not confirmed rules:         {cov['not_confirmed']}")
print(f"Retired rules:               {cov['retired']}")
for place in cov["places"]:
    print(
        f"  - {place['code']} ({place['name']}): "
        f"confirmed={place['confirmed']}, not_confirmed={place['not_confirmed']}, "
        f"retired={place['retired']}, last_checked={place['last_checked']}"
    )
due = cov.get("review_due") or []
if due:
    print(f"Review due (<=60d or past):  {len(due)}")
    for item in due:
        tag = "OVERDUE" if item["overdue"] else "DUE SOON"
        print(
            f"  * [{tag}] {item['place']} {item['id']} by {item['review_by']}: "
            f"{item.get('review_reason') or '—'}"
        )
PY
