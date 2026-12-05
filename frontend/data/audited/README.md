# Audited Rules Drop Folder

Drop audited JSON exports from the engine here before building:

- `frontend/data/audited/coverage.json` (matches `docs/schemas/coverage.schema.json` on `v2-all-states`)
- `frontend/data/audited/<ST>.json` (matches `docs/schemas/place-rules.schema.json` on `v2-all-states`, plus optional `approval_stage`, `review_by`, and `review_reason` fields)

When this folder contains no `.json` files, the front end runs with the local mock `frontend/src/data/coverage.json` and legacy fallback data.

Every build runs `node scripts/validate-audited.mjs` first and fails if any `.json` file in this folder does not match the schema.
