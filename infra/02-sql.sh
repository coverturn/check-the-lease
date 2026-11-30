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
"${GCLOUD}" secrets versions access latest \
  --secret=db-password \
  --project="${PROJECT_ID}" \
| python3 -c '
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request

gcloud, project, instance, db_user = sys.argv[1:5]
password = sys.stdin.read().strip()
token = subprocess.check_output([gcloud, "auth", "print-access-token"], text=True).strip()

base = f"https://sqladmin.googleapis.com/v1/projects/{project}/instances/{instance}/users"
headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}

req = urllib.request.Request(base, headers={"Authorization": f"Bearer {token}"})
with urllib.request.urlopen(req, timeout=30) as resp:
    users = json.loads(resp.read().decode("utf-8")).get("items", [])

exists = any(u.get("name") == db_user for u in users)
payload = json.dumps({"name": db_user, "password": password}).encode("utf-8")

if exists:
    url = f"{base}?name={db_user}"
    method = "PUT"
else:
    url = base
    method = "POST"

write_req = urllib.request.Request(url, data=payload, headers=headers, method=method)
with urllib.request.urlopen(write_req, timeout=30) as resp:
    op = json.loads(resp.read().decode("utf-8"))

op_name = op.get("name")
if op_name:
    op_url = f"https://sqladmin.googleapis.com/v1/projects/{project}/operations/{op_name}"
    for _ in range(60):
        poll = urllib.request.Request(op_url, headers={"Authorization": f"Bearer {token}"})
        with urllib.request.urlopen(poll, timeout=30) as resp:
            status = json.loads(resp.read().decode("utf-8")).get("status")
        if status == "DONE":
            break
        time.sleep(2)
print(f"Cloud SQL user {db_user} synchronized ({method}).")
' "${GCLOUD}" "${PROJECT_ID}" "${INSTANCE_NAME}" "${DB_USER}"
