import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMetrics,
  filterAndSortOpportunities,
  getFeePresetForMarket,
  opportunitiesToCsv,
  parseGeminiOpportunitiesJson,
  summarizePortfolio,
  summarizeWatchlist,
  validateScanProfileInput,
  type ArbitrageOpportunity,
  type WatchlistItem,
} from './arbitrage';

const baseOpp: ArbitrageOpportunity = {
  id: 'opp-1',
  title: 'Sony WH-1000XM5 Wireless Headphones',
  sku: 'WH1000XM5/B',
  category: 'Electronics & Audio',
  sourceMarket: 'Best Buy Open-Box',
  sourcePrice: 219.99,
  targetMarket: 'eBay',
  targetPrice: 315.0,
  marketplaceFeePct: 13.25,
  paymentFeePct: 0,
  fixedFee: 0.3,
  shippingCost: 11.5,
  prepAndTaxCost: 13.2,
  demandVelocity: 'High',
  confidence: 'Verified',
  notes: 'Strong resale velocity on eBay.',
  sources: [],
  scannedAt: '2026-12-03T12:00:00.000Z',
};

test('calculateMetrics computes exact spread, fees, net profit, ROI, margin, and break-even', () => {
  const m = calculateMetrics({
    sourcePrice: 100,
    targetPrice: 200,
    marketplaceFeePct: 10,
    paymentFeePct: 3,
    fixedFee: 0.5,
    shippingCost: 10,
    prepAndTaxCost: 5,
  });

  // Marketplace fee = $20, payment fee = $6, total fees/costs = 20 + 6 + 0.5 + 10 + 5 = 41.5
  assert.equal(m.grossSpread, 100);
  assert.equal(m.marketplaceFeeAmount, 20);
  assert.equal(m.paymentFeeAmount, 6);
  assert.equal(m.totalFeesAndCosts, 41.5);
  assert.equal(m.totalCapitalRequired, 115); // 100 + 10 + 5
  assert.equal(m.netProfit, 58.5); // 200 - 100 - 41.5
  assert.equal(m.roiPct, 50.9); // 58.5 / 115 = 50.869...
  assert.equal(m.profitMarginPct, 29.3); // 58.5 / 200 = 29.25
  assert.equal(m.breakEvenBuyPrice, 158.5); // 200 - 41.5
  assert.equal(m.dealGrade, 'A');
});

test('calculateMetrics assigns Pass grade when deal loses money', () => {
  const m = calculateMetrics({
    sourcePrice: 180,
    targetPrice: 200,
    marketplaceFeePct: 15,
    paymentFeePct: 0,
    fixedFee: 5,
    shippingCost: 10,
    prepAndTaxCost: 0,
  });

  assert.equal(m.netProfit, -25);
  assert.equal(m.dealGrade, 'Pass');
});

test('getFeePresetForMarket resolves known platforms and defaults cleanly', () => {
  assert.equal(getFeePresetForMarket('Amazon FBA').marketplaceFeePct, 15);
  assert.equal(getFeePresetForMarket('StockX').paymentFeePct, 3);
  assert.equal(getFeePresetForMarket('Poshmark').marketplaceFeePct, 20);
  assert.equal(getFeePresetForMarket('Local Facebook Marketplace').marketplaceFeePct, 0);
  assert.equal(getFeePresetForMarket('Unknown Platform').label, 'eBay');
});

test('filterAndSortOpportunities filters by search, category, minRoi, maxBuyPrice and sorts', () => {
  const secondOpp: ArbitrageOpportunity = {
    ...baseOpp,
    id: 'opp-2',
    title: 'LEGO Icons Concorde 10318',
    category: 'Collectibles & Lego',
    sourceMarket: 'Target Clearance',
    sourcePrice: 139.99,
    targetMarket: 'Amazon FBA',
    targetPrice: 229.99,
    marketplaceFeePct: 15,
    fixedFee: 5.75,
    shippingCost: 4.5,
    prepAndTaxCost: 8.4,
    demandVelocity: 'Medium',
  };

  const results = filterAndSortOpportunities([baseOpp, secondOpp], {
    search: 'lego',
    category: 'All Categories',
    targetMarket: 'All Markets',
    minRoiPct: 10,
    minNetProfit: 10,
    maxBuyPrice: 200,
    velocity: 'All',
    sortBy: 'netProfit',
    sortDir: 'desc',
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'opp-2');

  const sortedByBuyAsc = filterAndSortOpportunities([baseOpp, secondOpp], {
    search: '',
    category: 'All Categories',
    targetMarket: 'All Markets',
    minRoiPct: -100,
    minNetProfit: -100,
    maxBuyPrice: null,
    velocity: 'All',
    sortBy: 'sourcePrice',
    sortDir: 'asc',
  });
  assert.equal(sortedByBuyAsc[0].id, 'opp-2');
  assert.equal(sortedByBuyAsc[1].id, 'opp-1');
});

test('summarizePortfolio and summarizeWatchlist compute accurate rollups', () => {
  const enriched = filterAndSortOpportunities([baseOpp], {
    search: '',
    category: 'All Categories',
    targetMarket: 'All Markets',
    minRoiPct: -100,
    minNetProfit: -100,
    maxBuyPrice: null,
    velocity: 'All',
    sortBy: 'netProfit',
    sortDir: 'desc',
  });

  const portfolio = summarizePortfolio(enriched);
  assert.equal(portfolio.count, 1);
  assert.equal(portfolio.profitableCount, 1);
  assert.ok(portfolio.topNetProfit > 0);

  const watchlist: WatchlistItem[] = [
    { ...baseOpp, status: 'Acquired', savedAt: '2026-12-03T12:00:00Z', quantity: 2 },
    {
      ...baseOpp,
      id: 'opp-sold',
      status: 'Sold',
      savedAt: '2026-12-03T12:00:00Z',
      quantity: 1,
      actualSoldPrice: 340,
    },
  ];
  const wl = summarizeWatchlist(watchlist);
  assert.equal(wl.totalCount, 2);
  assert.equal(wl.acquiredCount, 1);
  assert.equal(wl.soldCount, 1);
  assert.ok(wl.realizedProfit > 0);
  assert.ok(wl.projectedProfit > 0);
  assert.ok(wl.deployedCapital > 0);
});

test('parseGeminiOpportunitiesJson parses fenced JSON arrays and applies fee presets', () => {
  const raw = [
    'Here are the current spreads found via search:',
    '```json',
    JSON.stringify([
      {
        title: 'DeWalt 20V MAX XR Impact Driver Kit',
        category: 'Tools & Hardware',
        sourceMarket: 'Home Depot Promo',
        sourcePrice: 129,
        sourceUrl: 'https://www.homedepot.com/p/example',
        targetMarket: 'Amazon FBA',
        targetPrice: 199.99,
        demandVelocity: 'High',
        notes: 'Promo bundle undercuts Amazon Buy Box.',
      },
      {
        title: 'Invalid Zero Price Item',
        sourcePrice: 0,
        targetPrice: 50,
      },
    ]),
    '```',
  ].join('\n');

  const parsed = parseGeminiOpportunitiesJson(raw, [
    { title: 'Home Depot', uri: 'https://www.homedepot.com/p/example' },
  ]);

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'DeWalt 20V MAX XR Impact Driver Kit');
  assert.equal(parsed[0].marketplaceFeePct, 15);
  assert.equal(parsed[0].confidence, 'Verified');
  assert.equal(parsed[0].sources.length, 1);
});

test('opportunitiesToCsv escapes commas and quotes properly', () => {
  const enriched = filterAndSortOpportunities(
    [{ ...baseOpp, title: 'Sony, "XM5" Headphones' }],
    {
      search: '',
      category: 'All Categories',
      targetMarket: 'All Markets',
      minRoiPct: -100,
      minNetProfit: -100,
      maxBuyPrice: null,
      velocity: 'All',
      sortBy: 'netProfit',
      sortDir: 'desc',
    }
  );
  const csv = opportunitiesToCsv(enriched);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[1].startsWith('"Sony, ""XM5"" Headphones"'));
});

test('validateScanProfileInput catches empty and out-of-range inputs', () => {
  const bad = validateScanProfileInput({
    name: '   ',
    query: '',
    maxBuyPrice: 0,
    minRoiPct: -5,
    minNetProfit: -10,
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.name);
  assert.ok(bad.errors.query);
  assert.ok(bad.errors.maxBuyPrice);
  assert.ok(bad.errors.minRoiPct);
  assert.ok(bad.errors.minNetProfit);

  const good = validateScanProfileInput({
    name: 'Audio Refurb Hunt',
    query: 'Sony Bose open box headphones',
    maxBuyPrice: 300,
    minRoiPct: 20,
    minNetProfit: 25,
  });
  assert.equal(good.valid, true);
  assert.deepEqual(good.errors, {});
});
