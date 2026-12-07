# Autopilot

Cycle: Gemini scan -> profit criteria -> Gemini audit -> Shopify DRAFT pre-order -> you publish -> buyers pay (held) -> funded -> YOU approve supplier order -> shipped -> delivery confirmed -> money released.

Hard rules in code (src/lib/lifecycle.ts, covered by tests):
- Buyer money stays held until delivery is confirmed.
- Supplier order needs full funding + 3 protection checks + a named human approval.
- Refund is always possible before delivery is confirmed.
- Never auto-publish. Never auto-place a supplier order.

Endpoints (header `x-admin-token`): POST /api/autopilot/run, GET /api/pipeline, POST /api/pipeline/:id/{live,payment,checks,ordered,shipped,delivered,release,refund}
Public (no admin token): POST /api/webhooks/shopify (HMAC-verified), GET /approve/:id?token=... (email link)

---

## 0. Run on your phone (Termux + Cloudflare Tunnel)

Gemini does the live scans and audits (it is the only model here that searches the live web).
A local model on the phone is not wired in.

1. Install **Termux from F-Droid** (the Play Store version is outdated).
2. In Termux:
   ```bash
   pkg install -y git
   git clone https://github.com/dwaynebroussard67-art/forge-zero.git
   cd forge-zero
   git checkout arena/8beb97f2-forge-zero
   bash scripts/termux-setup.sh
   ```
3. Fill in `.env` with `nano .env`: `GEMINI_API_KEY`, `AUTOPILOT_ADMIN_TOKEN`,
   `SHOPIFY_WEBHOOK_SECRET`, `SHOPIFY_STORE`, and `APP_URL` (set in step 5).
4. Start it with `npm start`. Run `termux-wake-lock` first, plug the phone in, and set
   Android battery optimization for Termux to "Unrestricted". Otherwise Android kills it.
5. Give it a public HTTPS address with Cloudflare Tunnel:
   ```bash
   pkg install -y cloudflared
   ```
   - **Quick tunnel (no account, testing only):** `cloudflared tunnel --url http://localhost:3000`
     prints a random `https://….trycloudflare.com` address. It changes on every restart, so the
     Shopify webhook breaks each time. Do not rely on this for money.
   - **Stable tunnel (recommended):** needs a free Cloudflare account and your domain on Cloudflare.
     Your domain (`forgemodedevelopment.com`) is registered at GoDaddy and its DNS is still at GoDaddy.
     Before running the commands below:
     1. In Cloudflare, add the site `forgemodedevelopment.com` (Free plan). Cloudflare copies the
        existing DNS records. Check that the website record (currently an A record pointing to
        `216.198.79.1`) is in the list. Add any records you need, such as email, before the next step.
     2. In GoDaddy, Domain Settings -> Nameservers -> change to the two nameservers Cloudflare gives you.
        Nameserver changes can take up to 24 hours to spread. Until then the old setup keeps working.
     3. Confirm the site still loads before you continue.
     ```bash
     cloudflared tunnel login
     cloudflared tunnel create forge-zero
     cloudflared tunnel route dns forge-zero orders.forgemodedevelopment.com
     cloudflared tunnel run --url http://localhost:3000 forge-zero
     ```
     Set `APP_URL=https://orders.forgemodedevelopment.com` in `.env`, restart `npm start`, then register the
     webhook (see section 2).

**Limits of running from a phone:**
- The phone must be on, awake, and online. When it is off, Shopify cannot reach it. Shopify
  retries failed webhooks for a limited time (about two days per its docs). Anything older
  than that is lost and must be reconciled by hand from Shopify's order list.
- Android may still stop Termux during updates or low-memory events. Check `npm start` each morning.
- A phone is not a hosted server. For unattended 24/7 running, use section 1 (Fly / Render / Cloud Run).

---

## 1. Deploy 24/7 with persistent storage

Pick ONE. Do not use Vercel (its serverless model kills long processes and local disk).

### Option A — Fly.io (recommended: simplest, $0–5/mo)

Files already in the repo: `Dockerfile`, `.dockerignore`, `fly.toml`.

```bash
fly auth login
fly apps create forge-zero
fly volumes create forge_zero_data --region dfw --size 1   # persistent disk
fly deploy
```

`fly.toml` sets `auto_stop_machines = false`, `min_machines_running = 1`, and mounts
the volume at `/data` with `DATA_DIR=/data` — so `pipeline.json` survives restarts and
redeploys, and the autopilot timer keeps running 24/7.

**Where to enter secrets:** Fly Dashboard -> your app -> **Secrets**, or CLI:

```bash
fly secrets set \
  GEMINI_API_KEY=... \
  SHOPIFY_STORE=ui6rv1-jn.myshopify.com \
  SHOPIFY_CLIENT_ID=... \
  SHOPIFY_CLIENT_SECRET=... \
  SHOPIFY_WEBHOOK_SECRET=... \
  AUTOPILOT_ADMIN_TOKEN=... \
  AUTOPILOT_PROFILES_JSON='[ ... ]' \
  APP_URL=https://forge-zero.fly.dev \
  RESEND_API_KEY=... \
  ALERT_EMAIL_TO=you@example.com \
  ALERT_EMAIL_FROM='Forge Zero <alerts@yourdomain.com>' \
  AFTERSHIP_API_KEY=... \
  AUTOPILOT_INTERVAL_MIN=60
```

`APP_URL` must be set BEFORE you register the webhook (step 2), because the webhook
callback URL and the email approve links are built from it.

### Option B — Render (blueprint)

`render.yaml` is included (service + 1 GB disk at `/data`).
Dashboard -> New -> Blueprint -> pick this repo -> it reads `render.yaml`.
**Set plan to `starter` (paid).** Free instances sleep after ~15 min idle, which stops
the autopilot timer and delays webhooks.
**Where to enter secrets:** Render Dashboard -> your service -> **Environment** -> add
each variable from the list above.

### Option C — Google Cloud Run + Firestore (Google-native, scales to zero)

`deploy-cloudrun.sh` automates it: enable Firestore, build with Cloud Build, store every
secret in **Secret Manager**, deploy with `--min-instances=1`.

```bash
PROJECT=my-project REGION=us-central1 ./deploy-cloudrun.sh
```

For each secret the script tells you to run
`gcloud secrets versions add NAME --data-file=-` and type the value.
**Where to enter secrets:** Google Cloud Console -> Secret Manager (or the `gcloud`
command above). They are injected into the service as env vars; nothing is in the image.

Cheaper variant: set `--min-instances=0` and add a Cloud Scheduler job that POSTs
`/api/autopilot/run` with the `x-admin-token` header every hour. Webhooks still work
because Cloud Run wakes on request; only the internal timer needs the always-on instance.

### Storage: Firestore vs volume

| | When | How |
|---|---|---|
| `FileStore` (JSON on disk) | Fly/Render with a volume, local dev | default; `DATA_DIR` points at the volume |
| `FirestoreStore` | Cloud Run (no persistent disk) | set `FIRESTORE_PROJECT_ID` |

`createPipelineStore()` (server/firestoreStore.ts) picks Firestore automatically when
`FIRESTORE_PROJECT_ID` is set, otherwise the file store. Firestore keeps an in-memory
cache loaded at boot and writes through on every save. On Cloud Run the service
account's default credentials are used — no key file needed.

Locally with Firestore: `export GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json`.

---

## 2. Shopify order webhook (paid orders -> buyer payments)

`POST /api/webhooks/shopify` accepts `orders/paid` and `orders/cancelled`.

- Verifies `X-Shopify-Hmac-Sha256` against `SHOPIFY_WEBHOOK_SECRET` — bad signatures get 401.
- Rejects webhooks whose `X-Shopify-Shop-Domain` is not `SHOPIFY_STORE`.
- `orders/paid` -> each line item's product is matched to a pipeline item and its line
  total is recorded via `recordBuyerPayment()`. A line item that takes an item from
  `live` to `funded` triggers the email alert (step 3).
- **Idempotent:** the Shopify order ID is stored in `paidOrderIds`, so Shopify retries
  can never double-count a payment.
- `orders/cancelled` -> refunds the item if delivery is not confirmed yet; ignored
  afterwards (as-is sale stands).

Register the subscription once (after `APP_URL` and `SHOPIFY_WEBHOOK_SECRET` are set):

```bash
curl -X POST https://YOUR-APP-URL/api/admin/register-webhook \
  -H "x-admin-token: $AUTOPILOT_ADMIN_TOKEN"
```

Where the webhook secret comes from: Shopify Dev Dashboard -> your app -> API credentials
-> "Webhook subscriptions" signing secret. Put it in `SHOPIFY_WEBHOOK_SECRET`.
You can also add the subscription by hand in Shopify Admin -> Settings -> Notifications
-> Webhooks (event `Order payment`, format JSON, URL `https://YOUR-APP-URL/api/webhooks/shopify`).

---

## 3. Funded email alert + one-tap approve

Uses **Resend** (resend.com, free tier 100 emails/day).

1. Create a Resend account, add your domain (or use their test sender for a quick start).
2. API key -> `RESEND_API_KEY`; your inbox -> `ALERT_EMAIL_TO`.
3. `ALERT_EMAIL_FROM` optional; defaults to `Forge Zero <onboarding@resend.dev>`.

When an item becomes `funded` (via webhook or manual `POST /api/pipeline/:id/payment`),
the server emails: product title, supplier cost, funds collected, resale price, expected
profit, ROI, source market/link, and a **one-tap Approve link**.

The link opens `/approve/:id?token=...` — a standalone page that
- tickboxes the 3 protection checks (save first if any are missing),
- takes your **name** and the **supplier order reference**,
- then calls `POST /api/pipeline/:id/ordered` (approve + mark ordered in one step).

Nothing is ordered for you: you place the supplier order in the supplier's site, then
record the approval here. The approve link contains the admin token — treat that email
like a password, and use an inbox only you can read.

If `RESEND_API_KEY`/`ALERT_EMAIL_TO` are unset, the alert is printed to the server log
(with the approve link), so nothing breaks.

---

## 4. Automatic delivery confirmation (AfterShip)

**Recommended: AfterShip** (aftership.com). One API covers UPS, FedEx, USPS, DHL,
OnTrac, Amazon Logistics, YunExpress, etc. Free tier: 100 shipments/month, more than
enough for pre-order volume. **Account needed:** an AfterShip account + an API key from
Settings -> API Keys -> put it in `AFTERSHIP_API_KEY`.

Why AfterShip over writing per-carrier integrations: carrier-native statuses, one
webhook/poll surface, and no per-carrier credentials to manage. 17Track works too
(same free-tier idea) — swap the class in `server/tracking.ts`.

How it flows: when you mark an item shipped with `POST /api/pipeline/:id/shipped`
(`{ "carrier": "UPS", "number": "1Z..." }`), the autopilot cycle asks AfterShip for the
status each tick (~60 min by default):

| AfterShip status | Delivery state |
|---|---|
| `Delivered` | `delivered` -> item stage `delivered`, money becomes releasable |
| `InTransit`, `OutForDelivery`, `InfoReceived` | `in_transit` (funds stay held) |
| `Exception`, `Failed`, `Expired` | `exception` (funds stay held; review manually) |
| anything else / no tracking / API down | `unknown` (funds stay held) |

The provider **never guesses** "delivered" — that is enforced by the `DeliveryProvider`
contract and covered by tests (`server/tracking.test.ts`). With no `AFTERSHIP_API_KEY`
the provider is manual-only and delivery must be confirmed by hand via
`POST /api/pipeline/:id/delivered`.

With `AUTOPILOT_HOLD_DAYS_AFTER_DELIVERY` (default 0) money is released right after
confirmed delivery; set it to e.g. `3` to wait out the return window first.

---

## What is NOT possible / still manual

- **Money movement is manual.** Neither Shopify payouts nor this app moves funds between
  accounts. The "held" ledger is a bookkeeping state; actually ring-fencing buyer money
  requires a separate holding account (that is the `ringFencedAccount` check).
- **Buyer payment capture is read-only.** `orders/paid` tells us Shopify already
  collected the money. The app never charges cards.
- **Supplier ordering is manual by design.** No supplier API is integrated; you buy, then
  record the approval. This is a locked rule, not a gap.
- **Listings are never published automatically.** Drafts only; you publish in Shopify Admin.
- **Shopify payouts timing** is Shopify's, not ours — money reaches your bank on Shopify's
  payout schedule after the order is paid.
- **AfterShip free tier caps monthly shipments** (100/mo). Beyond that it is billable.
- **Webhook delivery needs a public HTTPS URL.** Localhost testing requires a tunnel
  (e.g. `cloudflared tunnel`) and that URL in `APP_URL`.
- **Cloud Run can't use a volume**; that is why Firestore exists for that option.

## Tests

```bash
npx tsx --test src/lib/*.test.ts src/utils/*.test.ts server/*.test.ts
npx tsc --noEmit
```
