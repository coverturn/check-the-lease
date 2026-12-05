#!/usr/bin/env bash
# Create and populate named Secret Manager secrets without exposing values on command lines or logs.
# Requires GROQ_API_KEY in the environment (load .env silently in the calling shell before running).
# Idempotent: safe to re-run.
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-check-the-lease}"
GCLOUD="${GCLOUD:-$(command -v gcloud || echo "${HOME}/google-cloud-sdk/bin/gcloud")}"

if [[ -z "${GROQ_API_KEY:-}" ]]; then
  echo "Error: GROQ_API_KEY must be set in the environment (never pass it on the command line)." >&2
  exit 1
fi

for secret_name in groq-api-key engine-shared-key db-password database-url; do
  if ! "${GCLOUD}" secrets describe "${secret_name}" \
    --project="${PROJECT_ID}" >/dev/null 2>&1; then
    echo "Creating Secret Manager secret ${secret_name}..."
    "${GCLOUD}" secrets create "${secret_name}" \
      --replication-policy=automatic \
      --project="${PROJECT_ID}"
  fi
done

# Pipe GROQ_API_KEY from environment directly into Secret Manager stdin.
echo "Updating secret groq-api-key from environment..."
printf '%s' "${GROQ_API_KEY}" | "${GCLOUD}" secrets versions add groq-api-key \
  --data-file=- \
  --project="${PROJECT_ID}" >/dev/null

# Generate engine-shared-key once if no enabled version exists.
if ! "${GCLOUD}" secrets versions list engine-shared-key \
  --filter="state=ENABLED" \
  --format="value(name)" \
  --project="${PROJECT_ID}" | grep -q .; then
  echo "Generating random engine-shared-key and storing in Secret Manager..."
  openssl rand -hex 32 | tr -d '\n' | "${GCLOUD}" secrets versions add engine-shared-key \
    --data-file=- \
    --project="${PROJECT_ID}" >/dev/null
else
  echo "Secret engine-shared-key already has an enabled version."
fi

# Verify database secrets created by 02-sql.sh are populated.
for db_secret in db-password database-url; do
  if ! "${GCLOUD}" secrets versions list "${db_secret}" \
    --filter="state=ENABLED" \
    --format="value(name)" \
    --project="${PROJECT_ID}" | grep -q .; then
    echo "Error: secret ${db_secret} has no enabled version. Run infra/02-sql.sh first." >&2
    exit 1
  fi
done

echo "All required Secret Manager secrets are ready."
