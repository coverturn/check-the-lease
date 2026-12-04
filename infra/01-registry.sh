#!/usr/bin/env bash
# Create the single Artifact Registry Docker repository for ctl-engine.
# Idempotent: safe to re-run.
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-check-the-lease}"
REGION="us-central1"
REPO_NAME="ctl-engine"
GCLOUD="${GCLOUD:-$(command -v gcloud || echo "${HOME}/google-cloud-sdk/bin/gcloud")}"

if "${GCLOUD}" artifacts repositories describe "${REPO_NAME}" \
  --location="${REGION}" \
  --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "Artifact Registry repository ${REPO_NAME} already exists in ${REGION}."
else
  echo "Creating Artifact Registry repository ${REPO_NAME} in ${REGION}..."
  "${GCLOUD}" artifacts repositories create "${REPO_NAME}" \
    --repository-format=docker \
    --location="${REGION}" \
    --description="Check the Lease 2.0 engine container images" \
    --project="${PROJECT_ID}"
fi
