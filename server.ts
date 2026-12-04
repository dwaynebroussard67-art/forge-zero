import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  parseGeminiOpportunitiesJson,
  type DealAuditResult,
  type GroundingSource,
} from './src/lib/arbitrage.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractGroundingSources(response: unknown): GroundingSource[] {
  const res = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const chunks = res?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({
      uri,
      title: chunk?.web?.title?.trim() || new URL(uri).hostname,
    });
  }
  return sources;
}

function extractSearchQueries(response: unknown): string[] {
  const res = response as {
    candidates?: Array<{
      groundingMetadata?: {
        webSearchQueries?: string[];
      };
    }>;
  };
  return res?.candidates?.[0]?.groundingMetadata?.webSearchQueries ?? [];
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY?.trim() !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      ok: true,
      model: GEMINI_MODEL,
      geminiConfigured: hasKey,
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

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add it in your AI Studio Secrets panel to run live web arbitrage scans.',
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
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a precision retail and e-commerce arbitrage research engine. Use Google Search to check real current retail prices, clearance deals, and resale marketplace prices. Always return strictly valid JSON with realistic USD prices grounded in search results—never fabricate impossible spreads.',
          tools: [{ googleSearch: {} }],
        },
      });

      const rawText = response.text ?? '';
      const groundingSources = extractGroundingSources(response);
      const searchQueries = extractSearchQueries(response);
      const opportunities = parseGeminiOpportunitiesJson(rawText, groundingSources, targetMarket);

      if (opportunities.length === 0) {
        res.status(422).json({
          error:
            'Gemini completed the web search but could not extract structured price spreads for that query. Try a more specific product line or brand.',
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
      const message = error instanceof Error ? error.message : 'Unexpected Gemini API error.';
      console.error('[api/scan] Gemini search failed:', message);
      res.status(502).json({
        error: `Gemini Search scan failed: ${message}`,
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

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add it in your AI Studio Secrets panel to run deep-dive audits.',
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
      'Use Google Search to check current retail pricing, recent sold comps, brand gating/IP complaint risk, counterfeit or return risks, and typical sell-through speed.',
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
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a skeptical, quantitative e-commerce arbitrage risk analyst. Verify live market prices using Google Search and highlight real operational risks clearly.',
          tools: [{ googleSearch: {} }],
        },
      });

      const groundingSources = extractGroundingSources(response);
      const audit = parseAuditJson(response.text ?? '', groundingSources);
      res.json({ audit });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected Gemini API error.';
      console.error('[api/analyze] Gemini audit failed:', message);
      res.status(502).json({
        error: `Gemini deal audit failed: ${message}`,
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
