#!/usr/bin/env bash
# Deploy and execute the single Cloud Run job ctl-migrate to apply SQL migrations
# (including pgvector extension) and load packs/sample into Cloud SQL.
# Idempotent: safe to re-run.
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-check-the-lease}"
REGION="us-central1"
REPO_NAME="ctl-engine"
JOB_NAME="ctl-migrate"
INSTANCE_NAME="ctl-db"
SA_EMAIL="ctl-engine@${PROJECT_ID}.iam.gserviceaccount.com"
GCLOUD="${GCLOUD:-$(command -v gcloud || echo "${HOME}/google-cloud-sdk/bin/gcloud")}"

IMAGE_URI="${IMAGE_URI:-${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/engine:latest}"
PACK_DIR="${PACK_DIR:-packs/sample}"

echo "Deploying Cloud Run job ${JOB_NAME} with image ${IMAGE_URI} (PACK_PATH=/app/${PACK_DIR})..."
"${GCLOUD}" run jobs deploy "${JOB_NAME}" \
  --image="${IMAGE_URI}" \
  --region="${REGION}" \
  --service-account="${SA_EMAIL}" \
  --set-cloudsql-instances="${PROJECT_ID}:${REGION}:${INSTANCE_NAME}" \
  --cpu=1 \
  --memory=2Gi \
  --task-timeout=600 \
  --max-retries=1 \
  --set-env-vars="PACK_PATH=/app/${PACK_DIR},GCP_PROJECT_ID=${PROJECT_ID},OTEL_TRACES_EXPORTER=none" \
  --set-secrets="DATABASE_URL=database-url:latest" \
  --command="sh" \
  --args="-c,python -m engine db migrate && python -m engine db load-pack" \
  --project="${PROJECT_ID}" \
  --quiet

echo "Executing Cloud Run job ${JOB_NAME}..."
"${GCLOUD}" run jobs execute "${JOB_NAME}" \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --wait

echo "Migration and sample pack load complete."
