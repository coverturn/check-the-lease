#!/usr/bin/env bash
# Run all existing eval suites offline against recorded/smoke fixtures and print
# precision and recall per suite alongside the thresholds in evals/thresholds.yaml.
# Never makes live network calls and never modifies thresholds, cases, or answer keys.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -n "${PYTHON_BIN:-}" ]]; then
  PYTHON="$PYTHON_BIN"
elif [[ -x "$REPO_ROOT/.venv/bin/python" ]]; then
  PYTHON="$REPO_ROOT/.venv/bin/python"
else
  PYTHON="python3"
fi

FIXTURE="${EVAL_REPLAY_FIXTURE:-$REPO_ROOT/evals/fixtures/recorded_eval_responses.json}"
export CONFIRMED_ONLY="${CONFIRMED_ONLY:-false}"

cd "$REPO_ROOT"
exec "$PYTHON" - "$FIXTURE" "$@" <<'PY'
import sys
from pathlib import Path

from evals.replay import load_replay_fixture
from evals.run import DEFAULT_THRESHOLDS_PATH, SUITE_DIRS, run_suite
from evals.scoring import load_thresholds

fixture_path = Path(sys.argv[1])
report_only = "--report-only" in sys.argv[2:]
recorded_cases = load_replay_fixture(fixture_path)
thresholds = load_thresholds(DEFAULT_THRESHOLDS_PATH)

suite_plan = [
    ("leases", "replay"),
    ("injection", "replay"),
    ("leases-hard", "smoke"),
]

print(f"Offline Evals (fixture: {fixture_path.name}, thresholds: evals/thresholds.yaml)")
print("")
print(
    "| Suite | Mode | Cases | Precision | Min Prec | Recall | Min Rec | "
    "F1 | Min F1 | Grounding | Status |"
)
print("| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |")

any_failed = False
failure_notes: list[str] = []

for suite_name, mode in suite_plan:
    if suite_name not in SUITE_DIRS:
        continue
    if mode == "replay":
        report = run_suite(
            suite_name,
            replay_path=fixture_path,
            write_results=False,
        )
    else:
        report = run_suite(
            suite_name,
            smoke=True,
            write_results=False,
        )

    if suite_name == "injection":
        min_p_str = "—"
        min_r_str = "—"
        min_f1_str = "—"
    else:
        min_p_str = f"{thresholds.leases.min_precision:.2f}"
        min_r_str = f"{thresholds.leases.min_recall:.2f}"
        min_f1_str = f"{thresholds.leases.min_f1:.2f}"
    status = "PASS" if report.passed_thresholds else "FAIL"
    if not report.passed_thresholds:
        any_failed = True
        failure_notes.append(f"- {suite_name} ({mode}): {'; '.join(report.threshold_failures)}")

    print(
        f"| `{suite_name}` | {mode} | {len(report.cases)} | "
        f"{report.precision:.4f} | {min_p_str} | "
        f"{report.recall:.4f} | {min_r_str} | "
        f"{report.f1:.4f} | {min_f1_str} | "
        f"{report.grounding_rate:.1%} | **{status}** |"
    )

if failure_notes:
    print("")
    print("Threshold failures:")
    for note in failure_notes:
        print(note)

if any_failed and not report_only:
    sys.exit(1)
PY
