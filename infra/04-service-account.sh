#!/usr/bin/env bash
# Create the single least-privilege runtime service account (ctl-engine) and bind roles.
# Grants secretAccessor ONLY on the four named secrets (never project-wide).
# Idempotent: safe to re-run.
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-check-the-lease}"
SA_NAME="ctl-engine"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
GCLOUD="${GCLOUD:-$(command -v gcloud || echo "${HOME}/google-cloud-sdk/bin/gcloud")}"

if "${GCLOUD}" iam service-accounts describe "${SA_EMAIL}" \
  --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "Service account ${SA_EMAIL} already exists."
else
  echo "Creating service account ${SA_EMAIL}..."
  "${GCLOUD}" iam service-accounts create "${SA_NAME}" \
    --display-name="Check the Lease 2.0 Engine Runtime" \
    --project="${PROJECT_ID}"
fi

PROJECT_ROLES=(
  roles/cloudsql.client
  roles/cloudtrace.agent
  roles/logging.logWriter
)

for role in "${PROJECT_ROLES[@]}"; do
  echo "Binding ${role} to ${SA_EMAIL}..."
  "${GCLOUD}" projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="${role}" \
    --condition=None \
    --quiet >/dev/null
done

NAMED_SECRETS=(
  groq-api-key
  engine-shared-key
  db-password
  database-url
)

for secret_name in "${NAMED_SECRETS[@]}"; do
  echo "Granting roles/secretmanager.secretAccessor on secret ${secret_name} to ${SA_EMAIL}..."
  "${GCLOUD}" secrets add-iam-policy-binding "${secret_name}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="roles/secretmanager.secretAccessor" \
    --project="${PROJECT_ID}" \
    --quiet >/dev/null
done

echo "Service account ${SA_EMAIL} configured with least-privilege IAM."
