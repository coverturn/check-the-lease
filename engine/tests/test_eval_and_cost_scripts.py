"""Tests for offline cost/speed report generator and offline eval runner script."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from scripts.scan_cost_report import main as cost_report_main

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_scan_cost_report_runs_offline_and_writes_markdown_table(tmp_path: Path) -> None:
    out_md = tmp_path / "scan-cost.md"
    rc = cost_report_main(["--out", str(out_md)])
    assert rc == 0
    text = out_md.read_text(encoding="utf-8")
    assert "# Scan Cost and Speed Report" in text
    assert "`ca-01-deposit-and-entry`" in text
    assert "`ca-09-clean-standard`" in text
    assert "`inj-01-ignore-instructions`" in text
    assert "## Time per Pipeline Stage" in text
    assert "| ingest | plan | extract | analyse | self_check | score | escalate | output |" in text

    # Committed docs/scan-cost.md exists and has the same sections.
    committed = (REPO_ROOT / "docs" / "scan-cost.md").read_text(encoding="utf-8")
    assert "## Per-Scan Model Calls, Tokens, and Cost" in committed
    assert "## Time per Pipeline Stage" in committed


def test_run_evals_script_runs_offline_and_prints_precision_recall_and_thresholds() -> None:
    script = REPO_ROOT / "scripts" / "run_evals.sh"
    proc = subprocess.run(
        [str(script), "--report-only"],
        cwd=str(REPO_ROOT),
        env={"PATH": "/usr/bin:/bin", "PYTHON_BIN": sys.executable},
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"stdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
    assert "| Suite | Mode | Cases | Precision | Min Prec | Recall | Min Rec |" in proc.stdout
    assert "`leases`" in proc.stdout
    assert "`injection`" in proc.stdout
    assert "`leases-hard`" in proc.stdout
    assert "0.65" in proc.stdout  # min_precision from evals/thresholds.yaml
    assert "0.70" in proc.stdout  # min_recall from evals/thresholds.yaml
