.PHONY: eval test lint cost-report

PYTHON ?= $(shell if [ -x .venv/bin/python ]; then echo .venv/bin/python; else echo python3; fi)

eval:
	@./scripts/run_evals.sh

cost-report:
	@$(PYTHON) scripts/scan_cost_report.py

lint:
	@$(PYTHON) -m ruff check engine evals scripts
	@$(PYTHON) -m mypy engine evals scripts

test:
	@$(PYTHON) -m pytest -m "not live and not db" -q
