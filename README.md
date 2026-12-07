# FloatZero — Zero-Capital Buyer-First Deal Workbench

Zero-capital buyer-first deal calculator, cash-flow solver, and 4-step
pre-funded order workflow. Find buyers first, verify zero out-of-pocket cash
math, collect buyer funds, and purchase inventory strictly with buyer money.

Originally built in Google AI Studio; runs anywhere Node 20+ runs.

## Run it

```bash
npm install
cp .env.example .env   # optional — only needed for live AI scans
npm run dev            # http://localhost:3000
```

Production:

```bash
npm run build
npm start              # serves dist/ + API on $PORT (default 3000)
```

## Configuration

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `GEMINI_API_KEY` | No | — | Enables `/api/scan` and `/api/analyze`. Free key: https://aistudio.google.com/apikey |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model for scan/audit calls |
| `PORT` | No | `3000` | Server port |

The core workbench (Deal Calculator, 4-Step Workflow, Buyer Ledger, Deals
list) is 100% client-side and works with no API key at all — deals persist
in browser `localStorage`.

## API

- `GET /api/health` — `{ ok, model, geminiConfigured }`
- `POST /api/scan` — live web arbitrage scan via Gemini Search grounding
- `POST /api/analyze` — deep-dive deal audit via Gemini Search grounding

Both AI endpoints return `503` with a clear message when `GEMINI_API_KEY`
is not set; everything else keeps working.
