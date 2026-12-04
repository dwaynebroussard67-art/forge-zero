export type DemandVelocity = 'High' | 'Medium' | 'Low';
export type ConfidenceLevel = 'Verified' | 'Estimated';
export type WatchlistStatus = 'Watching' | 'Acquired' | 'Listed' | 'Sold';
export type DealGrade = 'A' | 'B' | 'C' | 'Pass';

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface MarketplaceFeePreset {
  id: string;
  label: string;
  marketplaceFeePct: number;
  paymentFeePct: number;
  fixedFee: number;
  defaultShippingCost: number;
}

export interface ArbitrageOpportunity {
  id: string;
  title: string;
  sku?: string;
  category: string;
  sourceMarket: string;
  sourcePrice: number;
  sourceUrl?: string;
  targetMarket: string;
  targetPrice: number;
  targetUrl?: string;
  marketplaceFeePct: number;
  paymentFeePct: number;
  fixedFee: number;
  shippingCost: number;
  prepAndTaxCost: number;
  demandVelocity: DemandVelocity;
  confidence: ConfidenceLevel;
  notes: string;
  sources: GroundingSource[];
  scannedAt: string;
  isSample?: boolean;
}

export interface FinancialMetrics {
  grossSpread: number;
  marketplaceFeeAmount: number;
  paymentFeeAmount: number;
  totalFeesAndCosts: number;
  totalCapitalRequired: number;
  netProfit: number;
  roiPct: number;
  profitMarginPct: number;
  breakEvenBuyPrice: number;
  dealGrade: DealGrade;
}

export interface EnrichedOpportunity extends ArbitrageOpportunity {
  metrics: FinancialMetrics;
}

export interface WatchlistItem extends ArbitrageOpportunity {
  status: WatchlistStatus;
  savedAt: string;
  quantity: number;
  actualSoldPrice?: number;
}

export interface ScanProfile {
  id: string;
  name: string;
  query: string;
  category: string;
  sourceMarkets: string[];
  targetMarket: string;
  maxBuyPrice: number;
  minRoiPct: number;
  minNetProfit: number;
  active: boolean;
  lastRunAt?: string;
}

export interface OpportunityFilter {
  search: string;
  category: string;
  targetMarket: string;
  minRoiPct: number;
  minNetProfit: number;
  maxBuyPrice: number | null;
  velocity: 'All' | DemandVelocity;
  sortBy: 'netProfit' | 'roiPct' | 'grossSpread' | 'sourcePrice';
  sortDir: 'desc' | 'asc';
}

export interface DealAuditResult {
  summary: string;
  riskFlags: string[];
  demandNotes: string;
  suggestedListingTitle: string;
  recommendedMaxBuy: number | null;
  sources: GroundingSource[];
}

export const MARKETPLACE_FEE_PRESETS: MarketplaceFeePreset[] = [
  {
    id: 'ebay',
    label: 'eBay',
    marketplaceFeePct: 13.25,
    paymentFeePct: 0,
    fixedFee: 0.3,
    defaultShippingCost: 11.5,
  },
  {
    id: 'amazon',
    label: 'Amazon FBA',
    marketplaceFeePct: 15.0,
    paymentFeePct: 0,
    fixedFee: 5.75,
    defaultShippingCost: 4.5,
  },
  {
    id: 'stockx',
    label: 'StockX',
    marketplaceFeePct: 9.0,
    paymentFeePct: 3.0,
    fixedFee: 0,
    defaultShippingCost: 14.0,
  },
  {
    id: 'mercari',
    label: 'Mercari',
    marketplaceFeePct: 10.0,
    paymentFeePct: 0,
    fixedFee: 0,
    defaultShippingCost: 9.5,
  },
  {
    id: 'poshmark',
    label: 'Poshmark',
    marketplaceFeePct: 20.0,
    paymentFeePct: 0,
    fixedFee: 0,
    defaultShippingCost: 0,
  },
  {
    id: 'walmart',
    label: 'Walmart Marketplace',
    marketplaceFeePct: 12.0,
    paymentFeePct: 0,
    fixedFee: 0,
    defaultShippingCost: 10.0,
  },
  {
    id: 'etsy',
    label: 'Etsy',
    marketplaceFeePct: 6.5,
    paymentFeePct: 3.0,
    fixedFee: 0.45,
    defaultShippingCost: 9.0,
  },
  {
    id: 'direct',
    label: 'Local / Direct',
    marketplaceFeePct: 0,
    paymentFeePct: 0,
    fixedFee: 0,
    defaultShippingCost: 0,
  },
];

export const CATEGORIES = [
  'All Categories',
  'Electronics & Audio',
  'Home & Kitchen',
  'Collectibles & Lego',
  'Sneakers & Streetwear',
  'Tools & Hardware',
  'Gaming & Consoles',
  'Camera & Optics',
] as const;

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function roundPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

export function getFeePresetForMarket(marketName: string): MarketplaceFeePreset {
  const normalized = marketName.trim().toLowerCase();
  if (normalized.includes('amazon')) return MARKETPLACE_FEE_PRESETS[1];
  if (normalized.includes('stockx') || normalized.includes('goat')) return MARKETPLACE_FEE_PRESETS[2];
  if (normalized.includes('mercari')) return MARKETPLACE_FEE_PRESETS[3];
  if (normalized.includes('poshmark')) return MARKETPLACE_FEE_PRESETS[4];
  if (normalized.includes('walmart')) return MARKETPLACE_FEE_PRESETS[5];
  if (normalized.includes('etsy')) return MARKETPLACE_FEE_PRESETS[6];
  if (normalized.includes('local') || normalized.includes('facebook') || normalized.includes('direct')) {
    return MARKETPLACE_FEE_PRESETS[7];
  }
  return MARKETPLACE_FEE_PRESETS[0]; // default eBay
}

export function calculateMetrics(
  input: Pick<
    ArbitrageOpportunity,
    | 'sourcePrice'
    | 'targetPrice'
    | 'marketplaceFeePct'
    | 'paymentFeePct'
    | 'fixedFee'
    | 'shippingCost'
    | 'prepAndTaxCost'
  >
): FinancialMetrics {
  const sourcePrice = Math.max(0, Number(input.sourcePrice) || 0);
  const targetPrice = Math.max(0, Number(input.targetPrice) || 0);
  const marketplaceFeePct = Math.max(0, Number(input.marketplaceFeePct) || 0);
  const paymentFeePct = Math.max(0, Number(input.paymentFeePct) || 0);
  const fixedFee = Math.max(0, Number(input.fixedFee) || 0);
  const shippingCost = Math.max(0, Number(input.shippingCost) || 0);
  const prepAndTaxCost = Math.max(0, Number(input.prepAndTaxCost) || 0);

  const grossSpread = roundCurrency(targetPrice - sourcePrice);
  const marketplaceFeeAmount = roundCurrency(targetPrice * (marketplaceFeePct / 100));
  const paymentFeeAmount = roundCurrency(targetPrice * (paymentFeePct / 100));
  const totalFeesAndCosts = roundCurrency(
    marketplaceFeeAmount + paymentFeeAmount + fixedFee + shippingCost + prepAndTaxCost
  );

  const totalCapitalRequired = roundCurrency(sourcePrice + shippingCost + prepAndTaxCost);
  const netProfit = roundCurrency(targetPrice - sourcePrice - totalFeesAndCosts);

  const roiPct =
    totalCapitalRequired > 0 ? roundPercent((netProfit / totalCapitalRequired) * 100) : 0;
  const profitMarginPct =
    targetPrice > 0 ? roundPercent((netProfit / targetPrice) * 100) : 0;

  const breakEvenBuyPrice = roundCurrency(
    Math.max(0, targetPrice - marketplaceFeeAmount - paymentFeeAmount - fixedFee - shippingCost - prepAndTaxCost)
  );

  let dealGrade: DealGrade = 'Pass';
  if (netProfit >= 35 && roiPct >= 25) {
    dealGrade = 'A';
  } else if (netProfit >= 15 && roiPct >= 15) {
    dealGrade = 'B';
  } else if (netProfit > 0 && roiPct >= 5) {
    dealGrade = 'C';
  }

  return {
    grossSpread,
    marketplaceFeeAmount,
    paymentFeeAmount,
    totalFeesAndCosts,
    totalCapitalRequired,
    netProfit,
    roiPct,
    profitMarginPct,
    breakEvenBuyPrice,
    dealGrade,
  };
}

export function enrichOpportunity(opp: ArbitrageOpportunity): EnrichedOpportunity {
  return {
    ...opp,
    metrics: calculateMetrics(opp),
  };
}

export function filterAndSortOpportunities(
  items: ArbitrageOpportunity[],
  filter: OpportunityFilter
): EnrichedOpportunity[] {
  const query = filter.search.trim().toLowerCase();

  const filtered = items
    .map(enrichOpportunity)
    .filter((item) => {
      if (query) {
        const haystack = [
          item.title,
          item.sku ?? '',
          item.category,
          item.sourceMarket,
          item.targetMarket,
          item.notes,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      if (filter.category && filter.category !== 'All Categories' && item.category !== filter.category) {
        return false;
      }

      if (
        filter.targetMarket &&
        filter.targetMarket !== 'All Markets' &&
        !item.targetMarket.toLowerCase().includes(filter.targetMarket.toLowerCase())
      ) {
        return false;
      }

      if (filter.velocity !== 'All' && item.demandVelocity !== filter.velocity) {
        return false;
      }

      if (item.metrics.roiPct < filter.minRoiPct) {
        return false;
      }

      if (item.metrics.netProfit < filter.minNetProfit) {
        return false;
      }

      if (filter.maxBuyPrice !== null && item.sourcePrice > filter.maxBuyPrice) {
        return false;
      }

      return true;
    });

  const multiplier = filter.sortDir === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    let diff = 0;
    switch (filter.sortBy) {
      case 'roiPct':
        diff = a.metrics.roiPct - b.metrics.roiPct;
        break;
      case 'grossSpread':
        diff = a.metrics.grossSpread - b.metrics.grossSpread;
        break;
      case 'sourcePrice':
        diff = a.sourcePrice - b.sourcePrice;
        break;
      case 'netProfit':
      default:
        diff = a.metrics.netProfit - b.metrics.netProfit;
        break;
    }
    if (diff === 0) {
      return a.title.localeCompare(b.title);
    }
    return diff * multiplier;
  });

  return filtered;
}

export function summarizePortfolio(items: EnrichedOpportunity[]) {
  if (items.length === 0) {
    return {
      count: 0,
      profitableCount: 0,
      avgRoiPct: 0,
      avgMarginPct: 0,
      topNetProfit: 0,
      totalEstProfit: 0,
      totalCapitalRequired: 0,
    };
  }

  let profitableCount = 0;
  let roiSum = 0;
  let marginSum = 0;
  let topNetProfit = -Infinity;
  let totalEstProfit = 0;
  let totalCapitalRequired = 0;

  for (const item of items) {
    if (item.metrics.netProfit > 0) profitableCount += 1;
    roiSum += item.metrics.roiPct;
    marginSum += item.metrics.profitMarginPct;
    if (item.metrics.netProfit > topNetProfit) {
      topNetProfit = item.metrics.netProfit;
    }
    if (item.metrics.netProfit > 0) {
      totalEstProfit += item.metrics.netProfit;
    }
    totalCapitalRequired += item.metrics.totalCapitalRequired;
  }

  return {
    count: items.length,
    profitableCount,
    avgRoiPct: roundPercent(roiSum / items.length),
    avgMarginPct: roundPercent(marginSum / items.length),
    topNetProfit: roundCurrency(topNetProfit === -Infinity ? 0 : topNetProfit),
    totalEstProfit: roundCurrency(totalEstProfit),
    totalCapitalRequired: roundCurrency(totalCapitalRequired),
  };
}

export function summarizeWatchlist(items: WatchlistItem[]) {
  let watchingCount = 0;
  let acquiredCount = 0;
  let listedCount = 0;
  let soldCount = 0;
  let projectedProfit = 0;
  let realizedProfit = 0;
  let deployedCapital = 0;

  for (const item of items) {
    const qty = Math.max(1, Math.round(item.quantity || 1));
    const effectiveTargetPrice =
      item.status === 'Sold' && typeof item.actualSoldPrice === 'number'
        ? item.actualSoldPrice
        : item.targetPrice;

    const metrics = calculateMetrics({
      ...item,
      targetPrice: effectiveTargetPrice,
    });

    if (item.status === 'Watching') {
      watchingCount += 1;
      projectedProfit += metrics.netProfit * qty;
    } else if (item.status === 'Acquired') {
      acquiredCount += 1;
      projectedProfit += metrics.netProfit * qty;
      deployedCapital += metrics.totalCapitalRequired * qty;
    } else if (item.status === 'Listed') {
      listedCount += 1;
      projectedProfit += metrics.netProfit * qty;
      deployedCapital += metrics.totalCapitalRequired * qty;
    } else if (item.status === 'Sold') {
      soldCount += 1;
      realizedProfit += metrics.netProfit * qty;
    }
  }

  return {
    totalCount: items.length,
    watchingCount,
    acquiredCount,
    listedCount,
    soldCount,
    projectedProfit: roundCurrency(projectedProfit),
    realizedProfit: roundCurrency(realizedProfit),
    deployedCapital: roundCurrency(deployedCapital),
  };
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function opportunitiesToCsv(items: EnrichedOpportunity[]): string {
  const headers = [
    'Title',
    'Category',
    'Source Market',
    'Buy Price',
    'Target Market',
    'Sell Price',
    'Gross Spread',
    'Est Fees & Shipping',
    'Net Profit',
    'ROI %',
    'Margin %',
    'Break-Even Buy',
    'Velocity',
    'Grade',
    'Source URL',
    'Target URL',
  ];

  const rows = items.map((item) =>
    [
      item.title,
      item.category,
      item.sourceMarket,
      item.sourcePrice.toFixed(2),
      item.targetMarket,
      item.targetPrice.toFixed(2),
      item.metrics.grossSpread.toFixed(2),
      item.metrics.totalFeesAndCosts.toFixed(2),
      item.metrics.netProfit.toFixed(2),
      item.metrics.roiPct.toFixed(1),
      item.metrics.profitMarginPct.toFixed(1),
      item.metrics.breakEvenBuyPrice.toFixed(2),
      item.demandVelocity,
      item.metrics.dealGrade,
      item.sourceUrl ?? '',
      item.targetUrl ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

function safeNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const cleaned = value.replace(/[^0-9.-]/g, '');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function safeVelocity(value: unknown): DemandVelocity {
  const s = String(value ?? '').toLowerCase();
  if (s.includes('high') || s.includes('fast')) return 'High';
  if (s.includes('low') || s.includes('slow')) return 'Low';
  return 'Medium';
}

function extractJsonArrayString(rawText: string): string | null {
  const trimmed = rawText.trim();
  // Try fenced ```json ... ``` first
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  // Check if object with opportunities key or direct array
  const firstBracket = candidate.indexOf('[');
  const lastBracket = candidate.lastIndexOf(']');
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket) && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    return candidate.slice(firstBracket, lastBracket + 1);
  }
  return null;
}

export function parseGeminiOpportunitiesJson(
  rawText: string,
  groundingSources: GroundingSource[] = [],
  defaultTargetMarket = 'eBay'
): ArbitrageOpportunity[] {
  const jsonText = extractJsonArrayString(rawText);
  if (!jsonText) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return [];
  }

  const list: unknown[] = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray((parsed as { opportunities?: unknown[] }).opportunities)
      ? (parsed as { opportunities: unknown[] }).opportunities
      : [];

  const now = new Date().toISOString();
  const results: ArbitrageOpportunity[] = [];

  for (let i = 0; i < list.length; i += 1) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;

    const title = String(obj.title ?? obj.productName ?? '').trim();
    if (!title) continue;

    const sourcePrice = roundCurrency(safeNumber(obj.sourcePrice ?? obj.buyPrice, 0));
    const targetPrice = roundCurrency(safeNumber(obj.targetPrice ?? obj.sellPrice, 0));
    if (sourcePrice <= 0 || targetPrice <= 0) continue;

    const sourceMarket = String(obj.sourceMarket ?? obj.buyMarket ?? 'Retail').trim() || 'Retail';
    const targetMarket =
      String(obj.targetMarket ?? obj.sellMarket ?? defaultTargetMarket).trim() || defaultTargetMarket;
    const preset = getFeePresetForMarket(targetMarket);

    const marketplaceFeePct = safeNumber(obj.marketplaceFeePct, preset.marketplaceFeePct);
    const paymentFeePct = safeNumber(obj.paymentFeePct, preset.paymentFeePct);
    const fixedFee = safeNumber(obj.fixedFee, preset.fixedFee);
    const shippingCost = safeNumber(obj.shippingCost, preset.defaultShippingCost);
    const prepAndTaxCost = safeNumber(obj.prepAndTaxCost, roundCurrency(sourcePrice * 0.06));

    const sourceUrl =
      typeof obj.sourceUrl === 'string' && /^https?:\/\//i.test(obj.sourceUrl.trim())
        ? obj.sourceUrl.trim()
        : undefined;
    const targetUrl =
      typeof obj.targetUrl === 'string' && /^https?:\/\//i.test(obj.targetUrl.trim())
        ? obj.targetUrl.trim()
        : undefined;

    results.push({
      id: `scan-${Date.now()}-${i}`,
      title,
      sku: typeof obj.sku === 'string' && obj.sku.trim() ? obj.sku.trim() : undefined,
      category: String(obj.category ?? 'Electronics & Audio').trim() || 'Electronics & Audio',
      sourceMarket,
      sourcePrice,
      sourceUrl,
      targetMarket,
      targetPrice,
      targetUrl,
      marketplaceFeePct,
      paymentFeePct,
      fixedFee,
      shippingCost,
      prepAndTaxCost,
      demandVelocity: safeVelocity(obj.demandVelocity ?? obj.velocity),
      confidence: groundingSources.length > 0 ? 'Verified' : 'Estimated',
      notes: String(obj.notes ?? obj.rationale ?? 'Live Gemini web price comparison.').trim(),
      sources: groundingSources.slice(0, 6),
      scannedAt: now,
      isSample: false,
    });
  }

  return results;
}

export function validateScanProfileInput(input: {
  name: string;
  query: string;
  maxBuyPrice: number;
  minRoiPct: number;
  minNetProfit: number;
}): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  if (!input.name.trim()) {
    errors.name = 'Profile name is required.';
  } else if (input.name.trim().length > 60) {
    errors.name = 'Profile name must be 60 characters or fewer.';
  }

  if (!input.query.trim()) {
    errors.query = 'Search keywords are required.';
  }

  if (!Number.isFinite(input.maxBuyPrice) || input.maxBuyPrice <= 0) {
    errors.maxBuyPrice = 'Max buy price must be greater than $0.';
  }

  if (!Number.isFinite(input.minRoiPct) || input.minRoiPct < 0 || input.minRoiPct > 500) {
    errors.minRoiPct = 'Minimum ROI must be between 0% and 500%.';
  }

  if (!Number.isFinite(input.minNetProfit) || input.minNetProfit < 0) {
    errors.minNetProfit = 'Minimum net profit cannot be negative.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function formatCurrency(value: number): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}$${Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPercent(value: number): string {
  return `${value >= 0 ? '' : '-'}${Math.abs(value).toFixed(1)}%`;
}
