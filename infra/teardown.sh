#!/usr/bin/env bash
# Tear down every Google Cloud resource created by infra/01-registry.sh through infra/07-wif.sh.
# WARNING: Destructive. Disables Cloud SQL deletion protection and permanently deletes the database.
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-check-the-lease}"
REGION="us-central1"
REPO_NAME="ctl-engine"
SERVICE_NAME="ctl-engine"
JOB_NAME="ctl-migrate"
INSTANCE_NAME="ctl-db"
SA_EMAIL="ctl-engine@${PROJECT_ID}.iam.gserviceaccount.com"
POOL_ID="github-pool"
PROVIDER_ID="github-provider"
GITHUB_REPO="${GITHUB_REPO:-coverturn/check-the-lease}"
GCLOUD="${GCLOUD:-$(command -v gcloud || echo "${HOME}/google-cloud-sdk/bin/gcloud")}"

PROJECT_NUMBER="$("${GCLOUD}" projects describe "${PROJECT_ID}" --format='value(projectNumber)')"
PRINCIPAL_SET="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/attribute.repository/${GITHUB_REPO}"

echo "Deleting Cloud Run service ${SERVICE_NAME}..."
"${GCLOUD}" run services delete "${SERVICE_NAME}" \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --quiet || true

echo "Deleting Cloud Run job ${JOB_NAME}..."
"${GCLOUD}" run jobs delete "${JOB_NAME}" \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --quiet || true

echo "Disabling deletion protection and deleting Cloud SQL instance ${INSTANCE_NAME}..."
"${GCLOUD}" sql instances patch "${INSTANCE_NAME}" \
  --no-deletion-protection \
  --project="${PROJECT_ID}" \
  --quiet || true
"${GCLOUD}" sql instances delete "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --quiet || true

echo "Deleting Artifact Registry repository ${REPO_NAME}..."
"${GCLOUD}" artifacts repositories delete "${REPO_NAME}" \
  --location="${REGION}" \
  --project="${PROJECT_ID}" \
  --quiet || true

for secret_name in groq-api-key engine-shared-key db-password database-url; do
  echo "Deleting Secret Manager secret ${secret_name}..."
  "${GCLOUD}" secrets delete "${secret_name}" \
    --project="${PROJECT_ID}" \
    --quiet || true
done

echo "Removing WIF project IAM binding and deleting Workload Identity provider/pool..."
"${GCLOUD}" projects remove-iam-policy-binding "${PROJECT_ID}" \
  --member="${PRINCIPAL_SET}" \
  --role="roles/run.developer" \
  --quiet >/dev/null 2>&1 || true

"${GCLOUD}" iam workload-identity-pools providers delete "${PROVIDER_ID}" \
  --workload-identity-pool="${POOL_ID}" \
  --location=global \
  --project="${PROJECT_ID}" \
  --quiet || true

"${GCLOUD}" iam workload-identity-pools delete "${POOL_ID}" \
  --location=global \
  --project="${PROJECT_ID}" \
  --quiet || true

echo "Removing service account IAM bindings and deleting ${SA_EMAIL}..."
for role in roles/cloudsql.client roles/cloudtrace.agent roles/logging.logWriter; do
  "${GCLOUD}" projects remove-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="${role}" \
    --quiet >/dev/null 2>&1 || true
done

"${GCLOUD}" iam service-accounts delete "${SA_EMAIL}" \
  --project="${PROJECT_ID}" \
  --quiet || true

echo "Teardown complete."
