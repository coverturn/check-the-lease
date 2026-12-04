# Check the Lease

A free AI tool that reads a US residential lease and explains it in plain English, so renters understand what they are signing before they sign it.

**Live:** [checkthelease.com](https://checkthelease.com)

## What it does

- Upload a lease as a PDF or text file and say which state it is for
- It extracts the text, reads it against that state's tenant law, and returns:
  - the key terms (rent, deposit, late fees, notice periods and so on)
  - potential issues, each with a severity and, where one applies, the statute it rests on
  - protections the lease is missing, for the renter and for the landlord
  - questions worth asking before signing
- A chat assistant answers follow-up questions about the lease and the state's rules
- English and Spanish output

It gives legal information, not legal advice, and the prompts are written to hold that line.

## Why

Thirty-plus pages of legal language, no lawyer, no time. Most renters sign without fully understanding the terms. Check the Lease makes the document readable in a couple of minutes.

## How the state law works

The model is not asked to remember statutes. The repository carries a dataset of 527 tenant-law rules across 56 jurisdictions (50 states, DC and five territories), nearly all with a statute citation. When a lease is analysed, the rules for the selected state are placed in the prompt and the model is told to cite only from that list.

Data: `worker/data/state-previews.json`. Lookup and prompt context: `worker/states.ts`.

A prompt is a request, not a guarantee, so the API checks the model's output before returning it (`worker/citations.ts`). A citation that is not on file for the selected state is removed, and so is any quote that does not appear in the uploaded lease. The plain-English point stays, without the unverified citation or quote. The response includes a `grounding` report with counts of what was kept and removed.

## Stack

- **Frontend:** React + TypeScript, built with Vite
- **API:** Hono on Cloudflare Workers
- **PDF parsing:** unpdf
- **Validation:** zod, on the intake, the chat request and the model's JSON output
- **AI:** Groq's OpenAI-compatible API (`openai/gpt-oss-120b` by default, set with the `GROQ_MODEL` variable). The provider sits behind one small module, `worker/llm.ts`.

Designed and built end to end, from the UX and interface through to the production frontend and backend.

## Project structure

```
frontend/            React + Vite app
worker/              Hono API (Cloudflare Workers)
worker/data/         State-law dataset
worker/__tests__/    Unit tests for the API layer
scripts/             Image conversion for the frontend
```

## Local development

Requires Node 22.

```bash
npm install                       # API dependencies
(cd frontend && npm install)      # frontend dependencies
npm run build:frontend            # build the React app into frontend/dist/public
npm run dev                       # run the worker locally (wrangler)
```

The optimised `.webp` images the frontend imports are committed. If a source JPEG changes, regenerate them with `npm run build:images` (Python 3 with Pillow).

The worker needs a `GROQ_API_KEY`. For local development put it in a `.dev.vars` file, which is git-ignored.

## Tests

```bash
npm test            # unit tests (vitest)
npm run typecheck   # TypeScript, API layer
```

The tests cover state lookup, the request and response schemas, the integrity of the state-law dataset, the citation and quote checks, and the API routes. One fixture is a real response recorded from the production model, so the checks are tested against what the model actually returns. They run on every push and pull request.

## Deploy

```bash
npm run build:frontend
npm run deploy      # wrangler deploy
```

## Law toolkit (`scripts/law`) & audited rules

The repository includes a reusable, tested Python toolkit (`scripts/law/`) and rule-pack CLI (`python -m engine rules ...`) for collecting official statutes, verifying quotes, importing audited rules, exporting front-end JSON + `coverage.json`, and running report-only source checks:

```bash
# Collect statutes (single page, whole chapter HTML with multi-version support, or official PDF)
python -m scripts.law collect page --url <URL> --out <file.md> --citation "<cite>" --collected-by <name>
python -m scripts.law collect chapter --url <URL> --out-dir <dir> --section-regex '<regex>' --collected-by <name>
python -m scripts.law collect pdf --url <URL> --out-dir <dir> --section-regex '<regex>' --collected-by <name>

# Verify statute integrity, completeness, rule quotes, and per-place tracker status
python -m scripts.law integrity --statutes-dir <dir> --report-out integrity.json
python -m scripts.law completeness --statutes-dir <dir>
python -m scripts.law quotes --rules-file <ST-final-rules.yaml> --statutes-dir <dir>
python -m scripts.law tracker --pack-path <pack> --integrity-report integrity.json

# Report-only daily fingerprint check (exit 0=unchanged, 1=changed, 2=unreachable; --apply runs Day-11 downgrades)
python -m scripts.law daily --pack <pack> --report law-daily-report.md

# Review diff, batch dry-run, audited import, finalize, append-only history, and schema-validated export
python -m engine rules diff packs/audited/<ST>/final-rules.yaml --place <ST>
python -m engine rules import-dir packs/audited --dry-run --approved-by <name> --approved-on YYYY-MM-DD
python -m engine rules import packs/audited/<ST>/final-rules.yaml --place <ST> --approved-by <name> --approved-on YYYY-MM-DD --approval-stage provisional
python -m engine rules finalize --place <ST> --approved-by <name> --approved-on YYYY-MM-DD
python -m engine rules history --place <ST>
python -m engine rules export --place ALL --pack-path <pack> --out-dir <out>

# One-command local end-to-end preview on packs/audited using a throwaway local DB (no cloud)
scripts/audited_preview.sh <out_dir> <approved_by> YYYY-MM-DD
```

Export contracts live in `docs/schemas/place-rules.schema.json` and `docs/schemas/coverage.schema.json` and are validated on every export. See [engine/README.md](engine/README.md) for full details, database setup, and API endpoints (`GET /v1/coverage`, `POST /v1/scans`, `POST /v1/ask`).

---

Built by [Ishmael McCalla](https://ishmaelmccalla.com).
