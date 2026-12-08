import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import OpenAI from 'openai';
import {
  parseGeminiOpportunitiesJson,
  type ArbitrageOpportunity,
  type DealAuditResult,
  type GroundingSource,
  type ScanProfile,
} from './src/lib/arbitrage.ts';
import { runCycle, DEFAULT_LIMITS, type DeliveryProvider } from './src/lib/autopilot.ts';
import {
  RuleViolation,
  approveAndMarkOrdered,
  confirmDelivery,
  markLive,
  markShipped,
  recordBuyerPayment,
  refund,
  releaseFunds,
} from './src/lib/lifecycle.ts';
import { createPipelineStore } from './server/firestoreStore.ts';
import { createDraftPreorder, registerOrderWebhook } from './server/shopify.ts';
import { handleShopifyWebhook, verifyShopifySignature } from './server/shopifyWebhook.ts';
import { sendFundedAlert } from './server/mailer.ts';
import { createDeliveryProvider } from './server/tracking.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const OPENAI_MODEL = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';

function getOpenAIClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_OPENAI_API_KEY') {
    return null;
  }
  return new OpenAI({ apiKey });
}

function extractGroundingSources(message: unknown): GroundingSource[] {
  const annotations = (message as { annotations?: unknown[] })?.annotations ?? [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const ann of annotations) {
    const citation = (ann as { url_citation?: { url?: string; title?: string } })?.url_citation;
    const uri = citation?.url?.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({
      uri,
      title: citation?.title?.trim() || new URL(uri).hostname,
    });
  }
  return sources;
}

function extractSearchQueries(_message: unknown): string[] {
  // OpenAI's hosted web search does not expose the query list the way Gemini does.
  return [];
}

function parseAuditJson(rawText: string, sources: GroundingSource[]): DealAuditResult {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');

  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<
        string,
        unknown
      >;
      const riskFlags = Array.isArray(parsed.riskFlags)
        ? parsed.riskFlags.map((item) => String(item).trim()).filter(Boolean)
        : [];
      const recBuy =
        typeof parsed.recommendedMaxBuy === 'number' && Number.isFinite(parsed.recommendedMaxBuy)
          ? Math.round(parsed.recommendedMaxBuy * 100) / 100
          : null;

      return {
        summary: String(parsed.summary ?? '').trim() || trimmed.slice(0, 400),
        riskFlags: riskFlags.length > 0 ? riskFlags : ['Verify condition & return window before purchase.'],
        demandNotes: String(parsed.demandNotes ?? 'Check recent 30-day sold comps.').trim(),
        suggestedListingTitle: String(parsed.suggestedListingTitle ?? '').trim(),
        recommendedMaxBuy: recBuy,
        sources,
      };
    } catch {
      // fall through to text summary
    }
  }

  return {
    summary: trimmed.slice(0, 600) || 'Audit completed.',
    riskFlags: ['Confirm seller authenticity and marketplace brand gating before purchasing.'],
    demandNotes: 'Review recent sold comps on the target marketplace to confirm velocity.',
    suggestedListingTitle: '',
    recommendedMaxBuy: null,
    sources,
  };
}


async function scanForProfile(profile: ScanProfile): Promise<ArbitrageOpportunity[]> {
  const ai = getOpenAIClient();
  if (!ai) throw new Error('OPENAI_API_KEY is not configured.');
  const prompt = [
    `Search the live web for real, current retail/online arbitrage opportunities matching: "${profile.query}".`,
    profile.category && profile.category !== 'All Categories' ? `Focus category: ${profile.category}.` : '',
    `Source markets to check: ${profile.sourceMarkets.join(', ')}.`,
    `Primary resale target marketplace: ${profile.targetMarket}.`,
    profile.maxBuyPrice > 0 ? `Keep source buy prices at or below $${profile.maxBuyPrice}.` : '',
    `Prioritize spreads targeting at least ${profile.minRoiPct}% ROI after resale fees.`,
    'Find 5 specific, real branded products (exact model numbers/SKUs when available) where current sale, clearance, open-box, or promo buy prices are meaningfully below current sold/market resale prices.',
    'Return ONLY a valid JSON array inside a ```json code block. Each object MUST have these exact keys:',
    '"title","sku","category","sourceMarket","sourcePrice"(number),"sourceUrl","targetMarket","targetPrice"(number),"targetUrl","shippingCost"(number),"demandVelocity"("High"|"Medium"|"Low"),"notes".',
    'category must be one of "Electronics & Audio", "Home & Kitchen", "Collectibles & Lego", "Sneakers & Streetwear", "Tools & Hardware", "Gaming & Consoles", "Camera & Optics".',
  ]
    .filter(Boolean)
    .join('\n');
  const completion = await ai.chat.completions.create({
    model: OPENAI_MODEL,
    messages: [
      {
        role: 'system',
        content:
          'You are a precision retail arbitrage research engine. Use web search to check real current prices. Return strictly valid JSON grounded in search results; never fabricate impossible spreads.',
      },
      { role: 'user', content: prompt },
    ],
    tools: [{ type: 'web_search_preview' }] as any,
  });
  const message = completion.choices[0]?.message;
  return parseGeminiOpportunitiesJson(
    message?.content ?? '',
    extractGroundingSources(message),
    profile.targetMarket
  );
}

async function auditOpportunity(opp: ArbitrageOpportunity): Promise<DealAuditResult> {
  const ai = getOpenAIClient();
  if (!ai) throw new Error('OPENAI_API_KEY is not configured.');
  const prompt = [
    `Perform a live arbitrage due-diligence audit for: ${opp.title} (${opp.category}).`,
    `Planned Buy: $${opp.sourcePrice.toFixed(2)} at ${opp.sourceMarket}. Target Resale: $${opp.targetPrice.toFixed(2)} on ${opp.targetMarket}.`,
    'Use web search to check current pricing, recent sold comps, brand gating, counterfeit/return risk, and sell-through speed.',
    'Return ONLY a JSON object inside a ```json block with keys: "summary","riskFlags"(string[]),"demandNotes","suggestedListingTitle"(65-80 chars),"recommendedMaxBuy"(number, keeps 20%+ ROI).',
  ].join('\n');
  const completion = await ai.chat.completions.create({
    model: OPENAI_MODEL,
    messages: [
      {
        role: 'system',
        content:
          'You are a skeptical e-commerce arbitrage risk analyst. Verify live market prices using web search and highlight real operational risks clearly.',
      },
      { role: 'user', content: prompt },
    ],
    tools: [{ type: 'web_search_preview' }] as any,
  });
  const message = completion.choices[0]?.message;
  return parseAuditJson(message?.content ?? '', extractGroundingSources(message));
}

// Delivery is only ever confirmed from carrier data (AfterShip when
// AFTERSHIP_API_KEY is set, otherwise manual-only => never auto-confirms).
const deliveryProvider = createDeliveryProvider();

function loadProfiles(): ScanProfile[] {
  try {
    const raw = process.env.AUTOPILOT_PROFILES_JSON;
    if (raw) return JSON.parse(raw) as ScanProfile[];
  } catch (e) {
    console.error('AUTOPILOT_PROFILES_JSON is not valid JSON:', e);
  }
  return [];
}

function requireAdmin(req: express.Request, res: express.Response): boolean {
  const token = process.env.AUTOPILOT_ADMIN_TOKEN?.trim();
  if (!token || req.header('x-admin-token') !== token) {
    res.status(401).json({ error: 'Admin token missing or wrong.' });
    return false;
  }
  return true;
}

function num(v: unknown): number {
  return Number(v);
}

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Standalone approval page linked from the funded email. No React needed. */
function approvePageHtml(item: {
  id: string; title: string; stage: string;
  supplierUpfrontNeeded: number; buyerFundsCollected: number;
  targetPrice: number; expectedNetProfit: number; roiPct: number;
  sourceMarket: string; sourceUrl?: string; auditSummary: string; riskFlags: string[];
  checks: { disclosedPreOrder: boolean; verifiedSupplierStock: boolean; ringFencedAccount: boolean };
}, token: string): string {
  const c = item.checks;
  const allChecks = c.disclosedPreOrder && c.verifiedSupplierStock && c.ringFencedAccount;
  const money = (n: number) => `$${n.toFixed(2)}`;
  const checkRow = (key: string, label: string, done: boolean) => `
    <label style="display:block;margin:6px 0">
      <input type="checkbox" data-check="${key}" ${done ? 'checked' : ''}> ${label}
    </label>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Approve supplier order — ${escHtml(item.title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:24px auto;padding:0 16px;color:#0f172a}
.card{border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:12px 0}
input[type=text]{width:100%;padding:8px;margin:4px 0 12px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box}
button{background:#1d4ed8;color:#fff;border:0;padding:10px 18px;border-radius:8px;font-size:15px;cursor:pointer}
button:disabled{background:#94a3b8;cursor:not-allowed}
#msg{margin-top:12px;font-weight:600}</style></head>
<body>
<h1>Approve supplier order</h1>
<div class="card">
  <h2>${escHtml(item.title)}</h2>
  <p>Stage: <strong>${escHtml(item.stage)}</strong></p>
  <table cellpadding="4">
    <tr><td>Supplier cost (needed)</td><td>${money(item.supplierUpfrontNeeded)}</td></tr>
    <tr><td>Buyer funds collected (held)</td><td>${money(item.buyerFundsCollected)}</td></tr>
    <tr><td>Resale price</td><td>${money(item.targetPrice)}</td></tr>
    <tr><td>Expected net profit</td><td>${money(item.expectedNetProfit)}</td></tr>
    <tr><td>ROI</td><td>${item.roiPct.toFixed(1)}%</td></tr>
    <tr><td>Source</td><td>${escHtml(item.sourceMarket)}${item.sourceUrl ? ` — <a href="${escHtml(item.sourceUrl)}">link</a>` : ''}</td></tr>
  </table>
  <p>${escHtml(item.auditSummary)}</p>
  <ul>${item.riskFlags.map((f) => `<li>${escHtml(f)}</li>`).join('')}</ul>
</div>
<div class="card">
  <h3>Protection checks (all 3 required)</h3>
  ${checkRow('disclosedPreOrder', 'Pre-order disclosed to buyer', c.disclosedPreOrder)}
  ${checkRow('verifiedSupplierStock', 'Supplier stock verified', c.verifiedSupplierStock)}
  ${checkRow('ringFencedAccount', 'Separate holding account in place', c.ringFencedAccount)}
  <button id="saveChecks" type="button">Save checks</button>
</div>
<div class="card">
  <h3>Place the supplier order yourself, then approve here</h3>
  <label>Your name (required)<input type="text" id="approvedBy" autocomplete="name"></label>
  <label>Supplier order reference (required)<input type="text" id="supplierOrderRef" placeholder="e.g. Best Buy order #123456789"></label>
  <button id="approve" type="button" ${allChecks && item.stage === 'funded' ? '' : 'disabled'}>Approve &amp; mark ordered</button>
  <div id="msg"></div>
</div>
<script>
const TOKEN = ${JSON.stringify(token)};
const ID = ${JSON.stringify(item.id)};
const msg = document.getElementById('msg');
async function post(action, body) {
  const r = await fetch('/api/pipeline/' + ID + '/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': TOKEN },
    body: JSON.stringify(body),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || ('HTTP ' + r.status));
  return out;
}
document.getElementById('saveChecks').onclick = async () => {
  try {
    const body = {};
    document.querySelectorAll('[data-check]').forEach((el) => { body[el.dataset.check] = el.checked; });
    await post('checks', body);
    msg.textContent = 'Checks saved. Reloading…';
    setTimeout(() => location.reload(), 600);
  } catch (e) { msg.textContent = e.message; }
};
document.getElementById('approve').onclick = async () => {
  try {
    await post('ordered', {
      approvedBy: document.getElementById('approvedBy').value,
      supplierOrderRef: document.getElementById('supplierOrderRef').value,
    });
    msg.textContent = 'Approved. Supplier order recorded.';
    document.getElementById('approve').disabled = true;
  } catch (e) { msg.textContent = e.message; }
};
</script>
</body></html>`;
}

async function startServer() {
  const app = express();
  // Shopify webhooks need the RAW body for HMAC verification — parse before JSON.
  app.use('/api/webhooks/shopify', express.raw({ type: 'application/json', limit: '1mb' }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const hasKey = Boolean(
      process.env.OPENAI_API_KEY?.trim() && process.env.OPENAI_API_KEY?.trim() !== 'MY_OPENAI_API_KEY'
    );
    res.json({
      ok: true,
      model: OPENAI_MODEL,
      openaiConfigured: hasKey,
    });
  });

  app.post('/api/scan', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const query = String(body.query ?? '').trim();
    const category = String(body.category ?? 'All Categories').trim();
    const targetMarket = String(body.targetMarket ?? 'eBay').trim() || 'eBay';
    const sourceMarkets = Array.isArray(body.sourceMarkets)
      ? body.sourceMarkets.map((m) => String(m).trim()).filter(Boolean)
      : ['Best Buy', 'Walmart', 'Target', 'Home Depot', 'Costco', 'Retail Clearance'];
    const maxBuyPrice = Number(body.maxBuyPrice);
    const minRoiPct = Number(body.minRoiPct);
    const count = Math.min(8, Math.max(3, Number(body.count) || 5));

    if (!query || query.length < 2) {
      res.status(400).json({ error: 'Please provide a search query or product category to scan.' });
      return;
    }

    const ai = getOpenAIClient();
    if (!ai) {
      res.status(503).json({
        error:
          'OPENAI_API_KEY is not configured on the server. Set it in your .env file to run live web arbitrage scans.',
      });
      return;
    }

    const budgetConstraint =
      Number.isFinite(maxBuyPrice) && maxBuyPrice > 0
        ? `Keep source buy prices at or below $${maxBuyPrice}.`
        : 'Include practical retail arbitrage price points ($25–$600).';
    const roiConstraint =
      Number.isFinite(minRoiPct) && minRoiPct > 0
        ? `Prioritize spreads targeting at least ${minRoiPct}% ROI after resale fees.`
        : 'Prioritize realistic positive net-margin spreads after platform fees and shipping.';

    const prompt = [
      `Search the live web for real, current retail/online arbitrage opportunities matching: "${query}".`,
      category !== 'All Categories' ? `Focus category: ${category}.` : '',
      `Source markets to check: ${sourceMarkets.join(', ')}.`,
      `Primary resale target marketplace: ${targetMarket} (or Amazon FBA / StockX / Mercari where resale comps are stronger).`,
      budgetConstraint,
      roiConstraint,
      `Find ${count} specific, real branded products (with exact model numbers/SKUs when available) where current sale, clearance, open-box, or promo buy prices are meaningfully below current sold/market resale prices.`,
      '',
      'Return ONLY a valid JSON array inside a ```json code block. Each object MUST have these exact keys:',
      '- "title": exact product name & model (string)',
      '- "sku": model number or SKU if known (string)',
      '- "category": one of "Electronics & Audio", "Home & Kitchen", "Collectibles & Lego", "Sneakers & Streetwear", "Tools & Hardware", "Gaming & Consoles", "Camera & Optics"',
      '- "sourceMarket": retailer/marketplace where it is cheaper (string)',
      '- "sourcePrice": realistic current buy price in USD (number)',
      '- "sourceUrl": direct product or retailer URL if found, else empty string (string)',
      '- "targetMarket": resale marketplace such as "eBay", "Amazon FBA", "StockX", "Mercari", "Walmart Marketplace" (string)',
      '- "targetPrice": realistic resale sold/market price in USD (number)',
      '- "targetUrl": resale listing or price guide URL if found, else empty string (string)',
      '- "shippingCost": realistic outbound shipping cost in USD (number)',
      '- "demandVelocity": "High", "Medium", or "Low"',
      '- "notes": concise 1-sentence explanation of why the price spread exists (promo, clearance, discontinued, bundle split, open-box, etc.)',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const response = await ai.chat.completions.create({
        model: OPENAI_MODEL,
        messages: [
          {
            role: 'system',
            content:
              'You are a precision retail and e-commerce arbitrage research engine. Use web search to check real current retail prices, clearance deals, and resale marketplace prices. Always return strictly valid JSON with realistic USD prices grounded in search results—never fabricate impossible spreads.',
          },
          { role: 'user', content: prompt },
        ],
        tools: [{ type: 'web_search_preview' }] as any,
      });

      const message = response.choices[0]?.message;
      const rawText = message?.content ?? '';
      const groundingSources = extractGroundingSources(message);
      const searchQueries = extractSearchQueries(message);
      const opportunities = parseGeminiOpportunitiesJson(rawText, groundingSources, targetMarket);

      if (opportunities.length === 0) {
        res.status(422).json({
          error:
            'OpenAI completed the web search but could not extract structured price spreads for that query. Try a more specific product line or brand.',
          groundingSources,
          searchQueries,
        });
        return;
      }

      res.json({
        opportunities,
        groundingSources,
        searchQueries,
        scannedAt: new Date().toISOString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected OpenAI API error.';
      console.error('[api/scan] OpenAI search failed:', message);
      res.status(502).json({
        error: `OpenAI search scan failed: ${message}`,
      });
    }
  });

  app.post('/api/analyze', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = String(body.title ?? '').trim();
    const sourceMarket = String(body.sourceMarket ?? '').trim();
    const targetMarket = String(body.targetMarket ?? 'eBay').trim();
    const sourcePrice = Number(body.sourcePrice) || 0;
    const targetPrice = Number(body.targetPrice) || 0;
    const category = String(body.category ?? '').trim();

    if (!title) {
      res.status(400).json({ error: 'Product title is required for deal audit.' });
      return;
    }

    const ai = getOpenAIClient();
    if (!ai) {
      res.status(503).json({
        error:
          'OPENAI_API_KEY is not configured on the server. Set it in your .env file to run deep-dive audits.',
      });
      return;
    }

    const prompt = [
      `Perform a live arbitrage due-diligence audit for this product:`,
      `Product: ${title}`,
      category ? `Category: ${category}` : '',
      `Planned Buy: $${sourcePrice.toFixed(2)} at ${sourceMarket || 'Retail'}`,
      `Target Resale: $${targetPrice.toFixed(2)} on ${targetMarket}`,
      '',
      'Use web search to check current retail pricing, recent sold comps, brand gating/IP complaint risk, counterfeit or return risks, and typical sell-through speed.',
      'Return ONLY a JSON object inside a ```json code block with these exact keys:',
      '- "summary": concise 2-3 sentence verdict on whether the spread is realistic right now (string)',
      '- "riskFlags": array of 2-4 concrete short risk warnings (e.g. brand gating, warranty transfer, bulky shipping, price race-to-bottom) (string[])',
      '- "demandNotes": 1-2 sentences on sell-through velocity and seasonal demand (string)',
      '- "suggestedListingTitle": SEO-optimized 65-80 char resale listing title for the target marketplace (string)',
      '- "recommendedMaxBuy": conservative maximum buy price in USD to protect a 20%+ ROI (number)',
    ]
      .filter(Boolean)
      .join('\n');

    try {
    const response = await ai.chat.completions.create({
      model: OPENAI_MODEL,
      messages: [
        {
          role: 'system',
          content:
            'You are a skeptical, quantitative e-commerce arbitrage risk analyst. Verify live market prices using web search and highlight real operational risks clearly.',
        },
        { role: 'user', content: prompt },
      ],
      tools: [{ type: 'web_search_preview' }] as any,
    });

    const message = response.choices[0]?.message;
    const groundingSources = extractGroundingSources(message);
    const audit = parseAuditJson(message?.content ?? '', groundingSources);
      res.json({ audit });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected OpenAI API error.';
      console.error('[api/analyze] OpenAI audit failed:', message);
      res.status(502).json({
        error: `OpenAI deal audit failed: ${message}`,
      });
    }
  });


  // ---------------- Autopilot ----------------
  const store = await createPipelineStore();
  const limits = {
    maxNewDraftsPerCycle: Number(process.env.AUTOPILOT_MAX_DRAFTS_PER_CYCLE) || DEFAULT_LIMITS.maxNewDraftsPerCycle,
    maxOpenItems: Number(process.env.AUTOPILOT_MAX_OPEN_ITEMS) || DEFAULT_LIMITS.maxOpenItems,
    holdDaysAfterDelivery: Number(process.env.AUTOPILOT_HOLD_DAYS_AFTER_DELIVERY) || 0,
  };
  let cycleRunning = false;

  async function cycle() {
    if (cycleRunning) return { error: 'A cycle is already running.' };
    cycleRunning = true;
    try {
      return await runCycle(loadProfiles(), {
        scan: scanForProfile,
        audit: (o) => auditOpportunity(o),
        createDraft: createDraftPreorder,
        delivery: deliveryProvider,
        store,
      }, limits);
    } finally {
      cycleRunning = false;
    }
  }

  app.post('/api/autopilot/run', async (req, res) => {
    if (!requireAdmin(req, res)) return;
    res.json(await cycle());
  });

  app.get('/api/pipeline', (req, res) => {
    if (!requireAdmin(req, res)) return;
    res.json({ items: store.all() });
  });

  // Owner actions. Every one goes through the rule checks in lifecycle.ts.
  app.post('/api/pipeline/:id/:action', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const item = store.get(req.params.id);
    if (!item) { res.status(404).json({ error: 'Not found.' }); return; }
    const b = (req.body ?? {}) as Record<string, unknown>;
    const stageBefore = item.stage;
    try {
      switch (req.params.action) {
        case 'live': markLive(item); break;
        case 'payment': recordBuyerPayment(item, num(b.amount)); break;
        case 'checks':
          item.checks = {
            disclosedPreOrder: Boolean(b.disclosedPreOrder ?? item.checks.disclosedPreOrder),
            verifiedSupplierStock: Boolean(b.verifiedSupplierStock ?? item.checks.verifiedSupplierStock),
            ringFencedAccount: Boolean(b.ringFencedAccount ?? item.checks.ringFencedAccount),
          };
          break;
        case 'ordered': approveAndMarkOrdered(item, String(b.approvedBy ?? ''), String(b.supplierOrderRef ?? '')); break;
        case 'shipped': markShipped(item, { carrier: String(b.carrier ?? ''), number: String(b.number ?? '') }); break;
        case 'delivered': confirmDelivery(item, 'manual', limits.holdDaysAfterDelivery); break;
        case 'release': releaseFunds(item); break;
        case 'refund': refund(item, String(b.reason ?? 'owner decision')); break;
        default: res.status(400).json({ error: 'Unknown action.' }); return;
      }
      store.save(item);
      if (stageBefore !== 'funded' && item.stage === 'funded') {
        void sendFundedAlert(item);
      }
      res.json({ item });
    } catch (e) {
      const status = e instanceof RuleViolation ? 409 : 500;
      res.status(status).json({ error: e instanceof Error ? e.message : 'Failed.' });
    }
  });

  // ---------------- Shopify webhook ----------------
  // Paid Shopify orders record themselves as buyer payments (idempotent).
  // No admin token here — Shopify signs with HMAC instead.
  app.post('/api/webhooks/shopify', (req, res) => {
    const secret = process.env.SHOPIFY_WEBHOOK_SECRET?.trim() ?? '';
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const hmac = req.header('x-shopify-hmac-sha256');
    const topic = req.header('x-shopify-topic') ?? '';
    const shop = req.header('x-shopify-shop-domain') ?? '';
    const expectedShop = process.env.SHOPIFY_STORE?.trim() ?? '';

    if (!secret || !verifyShopifySignature(raw, hmac, secret)) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }
    if (expectedShop && shop && shop !== expectedShop) {
      res.status(401).json({ error: 'Webhook from unexpected shop.' });
      return;
    }

    let order: Record<string, unknown>;
    try {
      order = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
    } catch {
      res.status(400).json({ error: 'Invalid JSON.' });
      return;
    }

    const result = handleShopifyWebhook(topic, order as never, store);
    for (const item of result.newlyFunded) {
      void sendFundedAlert(item);
    }
    res.json({ ok: true, ...result });
  });

  // One-time setup: subscribe Shopify to orders/paid + orders/cancelled.
  app.post('/api/admin/register-webhook', async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const appUrl = process.env.APP_URL?.trim();
    if (!appUrl) {
      res.status(400).json({ error: 'APP_URL is not set. Set it to your public URL first.' });
      return;
    }
    try {
      const sub = await registerOrderWebhook(appUrl);
      res.json({ ok: true, subscription: sub });
    } catch (e) {
      res.status(502).json({ error: e instanceof Error ? e.message : 'Webhook registration failed.' });
    }
  });

  // ---------------- One-tap approve page (from the funded email) ----------------
  app.get('/approve/:id', (req, res) => {
    const token = process.env.AUTOPILOT_ADMIN_TOKEN?.trim() ?? '';
    if (!token || req.query.token !== token) {
      res.status(403).send('Forbidden.');
      return;
    }
    const item = store.get(req.params.id);
    if (!item) {
      res.status(404).send('Not found.');
      return;
    }
    res.type('html').send(approvePageHtml(item, token));
  });

  const everyMin = Number(process.env.AUTOPILOT_INTERVAL_MIN);
  if (everyMin > 0) {
    setInterval(() => { cycle().then((r) => console.log('[autopilot]', JSON.stringify(r))); }, everyMin * 60_000);
    console.log(`Autopilot cycle every ${everyMin} min.`);
  }

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      // allowedHosts: accept any Host header (needed behind proxies/previews).
      // hmr: false — middleware mode has no HMR websocket of its own.
      server: { middlewareMode: true, allowedHosts: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Automated Arbitrage Engine server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
