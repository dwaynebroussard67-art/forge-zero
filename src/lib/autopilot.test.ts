import test from 'node:test';
import assert from 'node:assert/strict';
import { runCycle, DEFAULT_LIMITS, type PipelineStore } from './autopilot';
import type { ArbitrageOpportunity, ScanProfile } from './arbitrage';
import type { PipelineItem } from './lifecycle';

const profile: ScanProfile = {
  id: 'p', name: 'P', query: 'q', category: 'All Categories', sourceMarkets: ['Best Buy'],
  targetMarket: 'eBay', maxBuyPrice: 300, minRoiPct: 20, minNetProfit: 10, active: true,
};
const mk = (id: string, src: number, tgt: number, vel: 'High' | 'Low' = 'High'): ArbitrageOpportunity => ({
  id, title: `Item ${id}`, sku: `SKU${id}`, category: 'Electronics & Audio', sourceMarket: 'Best Buy',
  sourcePrice: src, targetMarket: 'eBay', targetPrice: tgt, marketplaceFeePct: 13, paymentFeePct: 0,
  fixedFee: 0.3, shippingCost: 10, prepAndTaxCost: 5, demandVelocity: vel, confidence: 'Estimated',
  notes: '', sources: [], scannedAt: '',
});
function memStore(): PipelineStore & { items: Map<string, PipelineItem> } {
  const items = new Map<string, PipelineItem>();
  return { items, all: () => [...items.values()], get: (id) => items.get(id), save: (i) => void items.set(i.id, i) };
}

test('drafts only deals that pass criteria and audit, never duplicates', async () => {
  const store = memStore();
  const deps = {
    scan: async () => [mk('1', 100, 200), mk('2', 100, 105), mk('3', 100, 200, 'Low'), mk('4', 100, 200)],
    audit: async (o: { sourcePrice: number; title: string }) => ({
      summary: 's', riskFlags: [], demandNotes: '', suggestedListingTitle: '',
      recommendedMaxBuy: o.title === 'Item 4' ? 50 : 120, sources: [],
    }),
    createDraft: async () => ({ productId: 'gid://1', handle: 'h' }),
    delivery: { status: async () => 'unknown' as const },
    store,
  };
  const r1 = await runCycle([profile], deps, DEFAULT_LIMITS);
  assert.deepEqual(r1.drafted, ['Item 1']);
  assert.equal(r1.skipped.length, 3);
  const r2 = await runCycle([profile], deps, DEFAULT_LIMITS);
  assert.deepEqual(r2.drafted, []); // deduped
  assert.equal(store.all()[0].stage, 'drafted');
});

test('carrier delivered => confirmed then released only after funded & shipped', async () => {
  const store = memStore();
  const it: PipelineItem = {
    id: 'a', key: 'k', title: 'T', stage: 'shipped', createdAt: '', updatedAt: '', sourceMarket: '',
    sourcePrice: 1, targetPrice: 2, quantity: 1, supplierUpfrontNeeded: 1, expectedNetProfit: 1, roiPct: 1,
    auditSummary: '', riskFlags: [], buyerFundsCollected: 5, fundsStatus: 'held',
    checks: { disclosedPreOrder: true, verifiedSupplierStock: true, ringFencedAccount: true },
    tracking: { carrier: 'UPS', number: '1' }, history: [],
  };
  store.save(it);
  const base = { scan: async () => [], audit: async () => { throw new Error('no'); }, createDraft: async () => { throw new Error('no'); }, store };
  await runCycle([], { ...base, delivery: { status: async () => 'in_transit' as const } });
  assert.equal(store.all()[0].stage, 'shipped');
  const r = await runCycle([], { ...base, delivery: { status: async () => 'delivered' as const } });
  assert.deepEqual(r.fundsReleased, ['T']);
  assert.equal(store.all()[0].fundsStatus, 'released');
});
