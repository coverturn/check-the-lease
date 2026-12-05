#!/usr/bin/env bash
# Enable required Google Cloud APIs for Check the Lease 2.0.
# Idempotent: safe to re-run.
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-check-the-lease}"
GCLOUD="${GCLOUD:-$(command -v gcloud || echo "${HOME}/google-cloud-sdk/bin/gcloud")}"

APIS=(
  run.googleapis.com
  sqladmin.googleapis.com
  artifactregistry.googleapis.com
  secretmanager.googleapis.com
  cloudtrace.googleapis.com
  logging.googleapis.com
  iam.googleapis.com
  iamcredentials.googleapis.com
  sts.googleapis.com
)

echo "Enabling required APIs on project ${PROJECT_ID}..."
"${GCLOUD}" services enable "${APIS[@]}" --project="${PROJECT_ID}"
echo "APIs enabled."
