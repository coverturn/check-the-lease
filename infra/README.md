# Check the Lease 2.0 — Google Cloud Infrastructure

This directory contains idempotent scripts that provision, deploy, migrate, and tear down the Check the Lease 2.0 Python engine (`ctl-engine`) on Google Cloud. Every change made to Google Cloud lives in these scripts.

- **Project:** `check-the-lease` (project number `175160845901`)
- **Region:** `us-central1` only
- **Hard cost boundary:** one Artifact Registry repository, one Cloud SQL `db-f1-micro` (10 GB SSD, zonal, no HA, no read replica), one Cloud Run service (`min=0`, `max=2`), one Cloud Run job, four named Secret Manager secrets, one runtime service account, and one Workload Identity pool + provider. No VPC connector, no load balancer, no static IP, no other paid service.

---

## What Exists on Google Cloud

| Resource | Name | Configuration / Tier | Region / Scope |
|---|---|---|---|
| Artifact Registry repo | `ctl-engine` | Docker (`STANDARD_REPOSITORY`) | `us-central1` |
| Cloud SQL instance | `ctl-db` | PostgreSQL 16 (`ENTERPRISE`, `db-f1-micro`, 10 GB `PD_SSD`, `storageAutoResize: false`, `ZONAL`, automated backups enabled at 03:00 UTC, deletion protection enabled, `pgvector` extension enabled) | `us-central1` |
| Cloud SQL database & user | `check_the_lease` / `ctl` | Random 24-byte hex password stored only in Secret Manager | `ctl-db` |
| Cloud Run service | `ctl-engine` | 1 vCPU, 2 GiB memory, 120s timeout, `min-instances=0`, `max-instances=2`, built-in Cloud SQL Unix socket connector, secrets mounted from Secret Manager, `DAILY_SPEND_CAP_USD=5.00`, `TRUSTED_CLIENT_IP_HEADER=X-Client-IP` | `us-central1` |
| Cloud Run job | `ctl-migrate` | 1 vCPU, 2 GiB memory, 600s timeout, runs `python -m engine db migrate && python -m engine db load-pack` | `us-central1` |
| Secret Manager secrets | `groq-api-key`, `engine-shared-key`, `db-password`, `database-url` | Automatic replication; values piped via stdin only | `check-the-lease` |
| Service account | `ctl-engine@check-the-lease.iam.gserviceaccount.com` | `roles/cloudsql.client`, `roles/cloudtrace.agent`, `roles/logging.logWriter` on project; `roles/secretmanager.secretAccessor` bound **only** on the four named secrets | `check-the-lease` |
| Workload Identity Federation | Pool `github-pool`, OIDC provider `github-provider` | Issuer `https://token.actions.githubusercontent.com`; restricted to `assertion.repository == 'coverturn/check-the-lease' && (assertion.ref == 'refs/heads/main' || assertion.ref == 'refs/heads/v2')`; `principalSet` granted `roles/artifactregistry.writer` on `ctl-engine`, `roles/run.developer` on project, `roles/iam.serviceAccountUser` on `ctl-engine` SA | `global` |

> **Health endpoint note:** Google Front End globally intercepts `/healthz` on `*.run.app` domains and returns a Google 404 before requests reach the container. The engine serves `{"ok": true}` on both `/healthz` (for local Docker health checks and `SPEC.md` §9) and `/health` (for Cloud Run smoke checks).
>
> **Proxy client-IP header note:** Cloud Run sets `TRUSTED_CLIENT_IP_HEADER=X-Client-IP` and ignores spoofable `X-Forwarded-For` values. When the Cloudflare Worker proxies visitor traffic to the engine, it must set `X-Client-IP` from `CF-Connecting-IP` so per-IP rate limiting tracks real callers.

---

## Script Reference

Run scripts in numerical order. Each script is idempotent and safe to re-run.

| Script | Purpose |
|---|---|
| `infra/00-apis.sh` | Enables the 9 required Google Cloud APIs (`run`, `sqladmin`, `artifactregistry`, `secretmanager`, `cloudtrace`, `logging`, `iam`, `iamcredentials`, `sts`). |
| `infra/01-registry.sh` | Creates the `ctl-engine` Docker Artifact Registry repository in `us-central1`. |
| `infra/02-sql.sh` | Creates `ctl-db` (PostgreSQL 16, `db-f1-micro`, 10 GB SSD, zonal, backups on, deletion protection on), creates database `check_the_lease`, generates a random password stored only in Secret Manager (`db-password`, `database-url`), and creates/updates PostgreSQL user `ctl` via the Cloud SQL Admin REST API with the password piped over stdin only. |
| `infra/03-secrets.sh` | Ensures all four secrets exist, pipes `$GROQ_API_KEY` from the environment straight into `groq-api-key` via stdin, generates a random 32-byte hex `engine-shared-key` if absent, and verifies `db-password` and `database-url` have enabled versions. Load `.env` silently in the calling shell first (`set -a && source .env && set +a`). |
| `infra/04-service-account.sh` | Creates the single runtime service account `ctl-engine` and grants least-privilege IAM roles (with `secretAccessor` scoped per secret, never project-wide). |
| `infra/05-deploy.sh` | Configures Docker auth, builds a `linux/amd64` container image from `engine/Dockerfile` (with `BAAI/bge-small-en-v1.5` baked in), pushes it to Artifact Registry, and deploys Cloud Run service `ctl-engine`. |
| `infra/06-migrate-job.sh` | Deploys and executes Cloud Run job `ctl-migrate` (`python -m engine db migrate && python -m engine db load-pack`) and waits for completion. |
| `infra/07-wif.sh` | Creates Workload Identity Pool `github-pool` and OIDC Provider `github-provider` locked to `coverturn/check-the-lease`, and binds deploy roles directly to the repository's `principalSet` (no service account key files). |
| `infra/teardown.sh` | **Destructive.** Disables Cloud SQL deletion protection and removes every resource created by `01`–`07`. |

---

## Estimated Monthly Cost (GCP List Price, `us-central1`)

| Service | Resource | List-Price Estimate / Month | Notes |
|---|---|---|---|
| Cloud SQL | `db-f1-micro` Enterprise, zonal, 24×7 | ~\$7.67 | Shared-core instance |
| Cloud SQL storage | 10 GB `PD_SSD`, auto-resize off | ~\$1.70 | \$0.17 / GB-month |
| Cloud SQL backups | Daily automated backups (<1 GB used) | ~\$0.08 | \$0.08 / GB-month |
| Cloud SQL IPv4 | Assigned IPv4 address (no VPC connector) | ~\$0.00–\$3.65 | \$0.005/hr if idle; required for built-in Cloud SQL connector without a VPC |
| Cloud Run | `ctl-engine` (`min=0`, `max=2`, 1 vCPU, 2 GiB) + `ctl-migrate` | ~\$0.00 | Scales to zero; free tier covers 180k vCPU-s & 360k GiB-s/month |
| Artifact Registry | `ctl-engine` repo (~1.5 GB total across recent tags) | ~\$0.00–\$0.15 | First 0.5 GB/month free, then \$0.10/GB-month |
| Secret Manager | 4 active secret versions | ~\$0.00 | Free tier covers 6 active versions and 10,000 accesses/month |
| Cloud Trace & Logging | Traces + structured JSON stdout logs | ~\$0.00 | Free tiers cover 2.5M spans/month and 50 GiB logs/month |
| **Total GCP** | | **~\$10–\$14 / month** | Plus Groq token usage capped by `DAILY_SPEND_CAP_USD=5.00` |

---

## How to Deploy

### Manual one-command deploy
From the repository root:

```bash
./infra/05-deploy.sh
./infra/06-migrate-job.sh   # run whenever SQL migrations or packs/sample change
```

### Automated CI/CD deploy (`.github/workflows/deploy.yml`)
Pushes to the `v2` branch (never `main`) automatically build, push, deploy `ctl-engine`, execute `ctl-migrate`, and run the `/health` + unauthenticated-401 smoke test using Workload Identity Federation (no JSON key files).

Set these three **Repository Variables** in GitHub (**Settings → Secrets and variables → Actions → Variables**):

| Variable | Value |
|---|---|
| `GCP_PROJECT_ID` | `check-the-lease` |
| `GCP_REGION` | `us-central1` |
| `WIF_PROVIDER` | `projects/175160845901/locations/global/workloadIdentityPools/github-pool/providers/github-provider` |

> **Repository transfer warning:** The Workload Identity Provider attribute condition explicitly names `coverturn/check-the-lease` and restricts token exchange to `refs/heads/main` and `refs/heads/v2` (`assertion.repository == 'coverturn/check-the-lease' && (assertion.ref == 'refs/heads/main' || assertion.ref == 'refs/heads/v2')`), and IAM bindings reference that exact repository `principalSet`. If this repository is moved to another GitHub account or renamed, you **must** re-run `GITHUB_REPO=<new-owner>/<new-repo> ./infra/07-wif.sh` before CI deploys will authenticate again.

---

## How to Roll Back to the Previous Revision

List recent Cloud Run revisions:

```bash
gcloud run revisions list \
  --service=ctl-engine \
  --region=us-central1 \
  --project=check-the-lease
```

Route 100% of traffic back to a known-good revision (instant, zero rebuild):

```bash
gcloud run services update-traffic ctl-engine \
  --region=us-central1 \
  --project=check-the-lease \
  --to-revisions=<PREVIOUS_REVISION_NAME>=100
```

Verify traffic routing and health:

```bash
gcloud run services describe ctl-engine \
  --region=us-central1 \
  --project=check-the-lease \
  --format="table(status.traffic[].revisionName,status.traffic[].percent)"
```

---

## How to Tear Down Everything

> **Warning:** This disables Cloud SQL deletion protection and permanently deletes the database, container images, secrets, Workload Identity Federation configuration, and runtime service account.

```bash
./infra/teardown.sh
```
