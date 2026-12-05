#!/usr/bin/env bash
# Build the engine Docker image (linux/amd64), push it to Artifact Registry,
# and deploy the single Cloud Run service ctl-engine (min 0, max 2 instances).
# Idempotent: safe to re-run.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

PROJECT_ID="${GCP_PROJECT_ID:-check-the-lease}"
REGION="us-central1"
REPO_NAME="ctl-engine"
SERVICE_NAME="ctl-engine"
INSTANCE_NAME="ctl-db"
SA_EMAIL="ctl-engine@${PROJECT_ID}.iam.gserviceaccount.com"

GCLOUD="${GCLOUD:-$(command -v gcloud || echo "${HOME}/google-cloud-sdk/bin/gcloud")}"
GCLOUD_DIR="$(dirname "${GCLOUD}")"
export PATH="${GCLOUD_DIR}:/Applications/Docker.app/Contents/Resources/bin:${PATH}"

DOCKER="${DOCKER:-$(command -v docker)}"
PACK_DIR="${PACK_DIR:-packs/sample}"
IMAGE_TAG="${IMAGE_TAG:-$(git -C "${REPO_ROOT}" rev-parse --short HEAD 2>/dev/null || echo manual)}"
IMAGE_BASE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/engine"
IMAGE_URI="${IMAGE_BASE}:${IMAGE_TAG}"
LATEST_URI="${IMAGE_BASE}:latest"

echo "Configuring Docker authentication for ${REGION}-docker.pkg.dev..."
"${GCLOUD}" auth configure-docker "${REGION}-docker.pkg.dev" --quiet

echo "Building linux/amd64 image ${IMAGE_URI} (PACK_DIR=${PACK_DIR})..."
"${DOCKER}" build \
  --platform linux/amd64 \
  --build-arg "PACK_DIR=${PACK_DIR}" \
  -f "${REPO_ROOT}/engine/Dockerfile" \
  -t "${IMAGE_URI}" \
  -t "${LATEST_URI}" \
  "${REPO_ROOT}"

echo "Pushing ${IMAGE_URI} and ${LATEST_URI}..."
"${DOCKER}" push "${IMAGE_URI}"
"${DOCKER}" push "${LATEST_URI}"

echo "Deploying Cloud Run service ${SERVICE_NAME} in ${REGION} (PACK_PATH=/app/${PACK_DIR})..."
"${GCLOUD}" run deploy "${SERVICE_NAME}" \
  --image="${IMAGE_URI}" \
  --region="${REGION}" \
  --platform=managed \
  --service-account="${SA_EMAIL}" \
  --add-cloudsql-instances="${PROJECT_ID}:${REGION}:${INSTANCE_NAME}" \
  --cpu=1 \
  --memory=2Gi \
  --timeout=120 \
  --min-instances=0 \
  --max-instances=2 \
  --allow-unauthenticated \
  --set-env-vars="PACK_PATH=/app/${PACK_DIR},DAILY_SPEND_CAP_USD=5.00,GCP_PROJECT_ID=${PROJECT_ID},TRUSTED_CLIENT_IP_HEADER=X-Client-IP,CONFIRMED_ONLY=true" \
  --set-secrets="GROQ_API_KEY=groq-api-key:latest,ENGINE_SHARED_KEY=engine-shared-key:latest,DATABASE_URL=database-url:latest" \
  --project="${PROJECT_ID}" \
  --quiet

echo "Deployment of ${SERVICE_NAME} complete."
