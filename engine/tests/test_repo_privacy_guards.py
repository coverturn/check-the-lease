"""Repository hygiene guards ensuring private audited law packs are never committed."""

from __future__ import annotations

import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_packs_audited_is_gitignored() -> None:
    gitignore = (REPO_ROOT / ".gitignore").read_text(encoding="utf-8")
    entries = {line.strip() for line in gitignore.splitlines() if line.strip()}
    assert "packs/audited/" in entries

    check = subprocess.run(
        ["git", "check-ignore", "packs/audited/TX/final-rules.yaml"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert check.returncode == 0, f"packs/audited/ is not ignored by git: {check.stderr}"


def test_no_tracked_files_under_packs_audited() -> None:
    """Fail loudly if git tracks ANY file under packs/audited/."""
    proc = subprocess.run(
        ["git", "ls-files", "packs/audited"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    tracked = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    assert tracked == [], (
        "packs/audited/ must never be tracked in this public repository. "
        f"Tracked files found: {tracked}"
    )
