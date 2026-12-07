#!/usr/bin/env bash
# Forge Zero on Google Cloud Run + Firestore (Google-native option).
# Secrets live in Google Secret Manager — never in this script or in chat.
# Prereqs: gcloud authenticated, billing enabled on the project.
#
# Usage:  PROJECT=my-project REGION=us-central1 ./deploy-cloudrun.sh
set -euo pipefail

PROJECT="${PROJECT:?Set PROJECT=your-gcp-project}"
REGION="${REGION:-us-central1}"
SERVICE="forge-zero"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/forge-zero/app:latest"

echo "== 1. Firestore database (one-time) =="
gcloud firestore databases create --database="(default)" --location="${REGION}" --project="${PROJECT}" || true

echo "== 2. Artifact Registry repo (one-time) =="
gcloud artifacts docker repos create forge-zero --repository-format=docker --location="${REGION}" --project="${PROJECT}" || true

echo "== 3. Build + push image =="
gcloud builds submit --tag "${IMAGE}" --project="${PROJECT}" .
# (or: docker build -t "${IMAGE}" . && docker push "${IMAGE}")

echo "== 4. Secrets in Secret Manager (one-time; you type the values) =="
for s in GEMINI_API_KEY SHOPIFY_STORE SHOPIFY_CLIENT_ID SHOPIFY_CLIENT_SECRET \
         AUTOPILOT_ADMIN_TOKEN AUTOPILOT_PROFILES_JSON APP_URL \
         SHOPIFY_WEBHOOK_SECRET RESEND_API_KEY ALERT_EMAIL_TO ALERT_EMAIL_FROM \
         AFTERSHIP_API_KEY; do
  gcloud secrets create "${s}" --project="${PROJECT}" --replication-policy=automatic || true
  echo "   -> now add the value:  gcloud secrets versions add ${s} --data-file=- --project=${PROJECT}"
done

echo "== 5. Deploy Cloud Run =="
# --min-instances=1 keeps the AUTOPILOT_INTERVAL_MIN timer running 24/7.
# (Alternative: --min-instances=0 + Cloud Scheduler POSTing /api/autopilot/run.)
gcloud run deploy "${SERVICE}" \
  --image "${IMAGE}" \
  --project="${PROJECT}" --region="${REGION}" \
  --min-instances=1 --port=3000 --allow-unauthenticated \
  --set-env-vars="NODE_ENV=production,FIRESTORE_PROJECT_ID=${PROJECT},AUTOPILOT_INTERVAL_MIN=60" \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest,SHOPIFY_STORE=SHOPIFY_STORE:latest,SHOPIFY_CLIENT_ID=SHOPIFY_CLIENT_ID:latest,SHOPIFY_CLIENT_SECRET=SHOPIFY_CLIENT_SECRET:latest,AUTOPILOT_ADMIN_TOKEN=AUTOPILOT_ADMIN_TOKEN:latest,AUTOPILOT_PROFILES_JSON=AUTOPILOT_PROFILES_JSON:latest,APP_URL=APP_URL:latest,SHOPIFY_WEBHOOK_SECRET=SHOPIFY_WEBHOOK_SECRET:latest,RESEND_API_KEY=RESEND_API_KEY:latest,ALERT_EMAIL_TO=ALERT_EMAIL_TO:latest,ALERT_EMAIL_FROM=ALERT_EMAIL_FROM:latest,AFTERSHIP_API_KEY=AFTERSHIP_API_KEY:latest"

echo "Done. Your URL is printed above — put it in APP_URL, then register the"
echo "Shopify webhook:  curl -X POST -H \"x-admin-token: <token>\" https://<url>/api/admin/register-webhook"
