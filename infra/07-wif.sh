#!/usr/bin/env bash
# Create one Workload Identity Pool and OIDC Provider restricted to coverturn/check-the-lease
# so GitHub Actions can deploy without any service account key file.
# Grants deploy roles directly to the repository's WIF principalSet (keeping a single service account).
# Idempotent: safe to re-run.
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-check-the-lease}"
REGION="us-central1"
REPO_NAME="ctl-engine"
SA_EMAIL="ctl-engine@${PROJECT_ID}.iam.gserviceaccount.com"
POOL_ID="github-pool"
PROVIDER_ID="github-provider"
GITHUB_REPO="${GITHUB_REPO:-coverturn/check-the-lease}"
GCLOUD="${GCLOUD:-$(command -v gcloud || echo "${HOME}/google-cloud-sdk/bin/gcloud")}"

PROJECT_NUMBER="$("${GCLOUD}" projects describe "${PROJECT_ID}" --format='value(projectNumber)')"

# 1. Create Workload Identity Pool if absent.
if "${GCLOUD}" iam workload-identity-pools describe "${POOL_ID}" \
  --location=global \
  --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "Workload Identity Pool ${POOL_ID} already exists."
else
  echo "Creating Workload Identity Pool ${POOL_ID}..."
  "${GCLOUD}" iam workload-identity-pools create "${POOL_ID}" \
    --location=global \
    --display-name="GitHub Actions Pool" \
    --project="${PROJECT_ID}"
fi

ATTR_CONDITION="assertion.repository == '${GITHUB_REPO}' && (assertion.ref == 'refs/heads/main' || assertion.ref == 'refs/heads/v2')"

# 2. Create or update OIDC Provider restricted strictly to GITHUB_REPO and main/v2 refs.
if "${GCLOUD}" iam workload-identity-pools providers describe "${PROVIDER_ID}" \
  --workload-identity-pool="${POOL_ID}" \
  --location=global \
  --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "Updating Workload Identity Provider ${PROVIDER_ID} condition for ${GITHUB_REPO} (main/v2 only)..."
  "${GCLOUD}" iam workload-identity-pools providers update-oidc "${PROVIDER_ID}" \
    --workload-identity-pool="${POOL_ID}" \
    --location=global \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.actor=assertion.actor,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="${ATTR_CONDITION}" \
    --project="${PROJECT_ID}" >/dev/null
else
  echo "Creating Workload Identity Provider ${PROVIDER_ID} for ${GITHUB_REPO} (main/v2 only)..."
  "${GCLOUD}" iam workload-identity-pools providers create-oidc "${PROVIDER_ID}" \
    --workload-identity-pool="${POOL_ID}" \
    --location=global \
    --display-name="GitHub Actions OIDC" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.actor=assertion.actor,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="${ATTR_CONDITION}" \
    --project="${PROJECT_ID}"
fi

PRINCIPAL_SET="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/attribute.repository/${GITHUB_REPO}"

# 3. Grant minimal deploy permissions directly to the repository's WIF principalSet.
echo "Granting roles/artifactregistry.writer on ${REPO_NAME} to ${GITHUB_REPO}..."
"${GCLOUD}" artifacts repositories add-iam-policy-binding "${REPO_NAME}" \
  --location="${REGION}" \
  --member="${PRINCIPAL_SET}" \
  --role="roles/artifactregistry.writer" \
  --project="${PROJECT_ID}" \
  --quiet >/dev/null

echo "Granting roles/run.developer on ${PROJECT_ID} to ${GITHUB_REPO}..."
"${GCLOUD}" projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="${PRINCIPAL_SET}" \
  --role="roles/run.developer" \
  --condition=None \
  --quiet >/dev/null

echo "Granting roles/iam.serviceAccountUser on ${SA_EMAIL} to ${GITHUB_REPO}..."
"${GCLOUD}" iam service-accounts add-iam-policy-binding "${SA_EMAIL}" \
  --member="${PRINCIPAL_SET}" \
  --role="roles/iam.serviceAccountUser" \
  --project="${PROJECT_ID}" \
  --quiet >/dev/null

PROVIDER_RESOURCE="projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/providers/${PROVIDER_ID}"
echo "Workload Identity Federation configured."
echo "Set GitHub repository variable WIF_PROVIDER=${PROVIDER_RESOURCE}"
