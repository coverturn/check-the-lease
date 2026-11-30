"""Module entrypoint enabling ``python -m engine scan <file> --state CA``."""

from __future__ import annotations

from engine.cli import run_cli

if __name__ == "__main__":
    raise SystemExit(run_cli())
