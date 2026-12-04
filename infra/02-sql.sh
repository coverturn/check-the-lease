#!/usr/bin/env bash
# Provision the single Cloud SQL PostgreSQL 16 instance (db-f1-micro, 10 GB SSD, zonal)
# and create the application database and user with a random password stored ONLY in Secret Manager.
# Idempotent: safe to re-run.
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-check-the-lease}"
REGION="us-central1"
INSTANCE_NAME="ctl-db"
DB_NAME="check_the_lease"
DB_USER="ctl"
GCLOUD="${GCLOUD:-$(command -v gcloud || echo "${HOME}/google-cloud-sdk/bin/gcloud")}"

# 1. Create Cloud SQL instance within approved hard cost limits.
if "${GCLOUD}" sql instances describe "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "Cloud SQL instance ${INSTANCE_NAME} already exists."
else
  echo "Creating Cloud SQL PostgreSQL 16 instance ${INSTANCE_NAME} (db-f1-micro, 10GB SSD, zonal)..."
  "${GCLOUD}" sql instances create "${INSTANCE_NAME}" \
    --database-version=POSTGRES_16 \
    --edition=ENTERPRISE \
    --tier=db-f1-micro \
    --region="${REGION}" \
    --storage-type=SSD \
    --storage-size=10GB \
    --no-storage-auto-increase \
    --availability-type=zonal \
    --backup-start-time=03:00 \
    --deletion-protection \
    --project="${PROJECT_ID}"
fi

# 2. Ensure application database exists.
if "${GCLOUD}" sql databases describe "${DB_NAME}" \
  --instance="${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "Database ${DB_NAME} already exists on ${INSTANCE_NAME}."
else
  echo "Creating database ${DB_NAME} on ${INSTANCE_NAME}..."
  "${GCLOUD}" sql databases create "${DB_NAME}" \
    --instance="${INSTANCE_NAME}" \
    --project="${PROJECT_ID}"
fi

# 3. Ensure Secret Manager secrets exist for db-password and database-url.
for secret_name in db-password database-url; do
  if ! "${GCLOUD}" secrets describe "${secret_name}" \
    --project="${PROJECT_ID}" >/dev/null 2>&1; then
    echo "Creating Secret Manager secret ${secret_name}..."
    "${GCLOUD}" secrets create "${secret_name}" \
      --replication-policy=automatic \
      --project="${PROJECT_ID}"
  fi
done

# 4. Generate random DB password once and store ONLY in Secret Manager via stdin.
if ! "${GCLOUD}" secrets versions list db-password \
  --filter="state=ENABLED" \
  --format="value(name)" \
  --project="${PROJECT_ID}" | grep -q .; then
  echo "Generating random database password and storing in Secret Manager..."
  openssl rand -hex 24 | tr -d '\n' | "${GCLOUD}" secrets versions add db-password \
    --data-file=- \
    --project="${PROJECT_ID}" >/dev/null
else
  echo "Secret db-password already has an enabled version."
fi

# 5. Store/refresh database-url in Secret Manager via stdin without exposing the password.
if ! "${GCLOUD}" secrets versions list database-url \
  --filter="state=ENABLED" \
  --format="value(name)" \
  --project="${PROJECT_ID}" | grep -q .; then
  echo "Writing database-url secret to Secret Manager..."
  "${GCLOUD}" secrets versions access latest \
    --secret=db-password \
    --project="${PROJECT_ID}" \
  | python3 -c '
import sys
pw = sys.stdin.read().strip()
project, region, instance, db, user = sys.argv[1:6]
url = f"postgresql://{user}:{pw}@/{db}?host=/cloudsql/{project}:{region}:{instance}"
sys.stdout.write(url)
' "${PROJECT_ID}" "${REGION}" "${INSTANCE_NAME}" "${DB_NAME}" "${DB_USER}" \
  | "${GCLOUD}" secrets versions add database-url \
      --data-file=- \
      --project="${PROJECT_ID}" >/dev/null
else
  echo "Secret database-url already has an enabled version."
fi

# 6. Create or update the PostgreSQL user via Cloud SQL Admin REST API (password via stdin pipe only).
echo "Ensuring Cloud SQL user ${DB_USER} exists with Secret Manager password..."
ACCESS_TOKEN="$("${GCLOUD}" auth print-access-token)"
USERS_URL="https://sqladmin.googleapis.com/v1/projects/${PROJECT_ID}/instances/${INSTANCE_NAME}/users"

if "${GCLOUD}" sql users list \
  --instance="${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --format="value(name)" | grep -qx "${DB_USER}"; then
  METHOD="PUT"
  TARGET_URL="${USERS_URL}?name=${DB_USER}"
else
  METHOD="POST"
  TARGET_URL="${USERS_URL}"
fi

OP_JSON="$("${GCLOUD}" secrets versions access latest \
  --secret=db-password \
  --project="${PROJECT_ID}" \
  | python3 -c 'import json, sys; print(json.dumps({"name": sys.argv[1], "password": sys.stdin.read().strip()}))' "${DB_USER}" \
  | curl -sSf -X "${METHOD}" \
      -H "Authorization: Bearer ${ACCESS_TOKEN}" \
      -H "Content-Type: application/json" \
      --data-binary @- \
      "${TARGET_URL}")"

OP_NAME="$(printf '%s' "${OP_JSON}" | python3 -c 'import json, sys; print(json.load(sys.stdin).get("name", ""))')"
if [[ -n "${OP_NAME}" ]]; then
  "${GCLOUD}" sql operations wait "${OP_NAME}" \
    --project="${PROJECT_ID}" \
    --timeout=180 >/dev/null
fi
echo "Cloud SQL user ${DB_USER} synchronized (${METHOD})."
