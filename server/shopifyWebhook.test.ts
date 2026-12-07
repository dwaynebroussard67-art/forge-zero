import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  extractOrderPayments,
  handleShopifyWebhook,
  normalizeProductId,
  verifyShopifySignature,
} from './shopifyWebhook.ts';
import type { PipelineStore } from '../src/lib/autopilot.ts';
import type { PipelineItem } from '../src/lib/lifecycle.ts';

function sign(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('base64');
}

function makeItem(overrides: Partial<PipelineItem> = {}): PipelineItem {
  return {
    id: 'pl-1',
    key: 'widget@best-buy',
    title: 'Widget X100',
    stage: 'live',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    sourceMarket: 'Best Buy',
    sourcePrice: 100,
    targetPrice: 150,
    quantity: 1,
    supplierUpfrontNeeded: 100,
    expectedNetProfit: 40,
    roiPct: 40,
    auditSummary: 'Looks good.',
    riskFlags: [],
    shopifyProductId: 'gid://shopify/Product/555',
    buyerFundsCollected: 0,
    fundsStatus: 'none',
    checks: { disclosedPreOrder: true, verifiedSupplierStock: true, ringFencedAccount: true },
    history: [],
    ...overrides,
  };
}

function makeStore(items: PipelineItem[]): PipelineStore {
  const map = new Map(items.map((i) => [i.id, i]));
  return {
    all: () => [...map.values()],
    get: (id) => map.get(id),
    save: (item) => { map.set(item.id, item); },
  };
}

describe('verifyShopifySignature', () => {
  it('accepts a valid HMAC and rejects a tampered body', () => {
    const body = Buffer.from('{"id":1}');
    const good = sign(body.toString(), 's3cret');
    assert.equal(verifyShopifySignature(body, good, 's3cret'), true);
    assert.equal(verifyShopifySignature(Buffer.from('{"id":2}'), good, 's3cret'), false);
    assert.equal(verifyShopifySignature(body, undefined, 's3cret'), false);
    assert.equal(verifyShopifySignature(body, good, ''), false);
  });
});

describe('normalizeProductId', () => {
  it('normalizes GIDs and numeric IDs to the same string', () => {
    assert.equal(normalizeProductId('gid://shopify/Product/555'), '555');
    assert.equal(normalizeProductId(555), '555');
    assert.equal(normalizeProductId(undefined), '');
  });
});

describe('extractOrderPayments', () => {
  it('extracts one payment per line item at line total', () => {
    const payments = extractOrderPayments({
      id: 9001,
      line_items: [
        { product_id: 555, price: '150.00', quantity: 2 },
        { product_id: 777, price: '20.00', quantity: 1 },
      ],
    });
    assert.deepEqual(payments, [
      { orderId: '9001', productId: '555', amount: 300 },
      { orderId: '9001', productId: '777', amount: 20 },
    ]);
  });
});

describe('handleShopifyWebhook orders/paid', () => {
  it('records a buyer payment and flags newly funded items', () => {
    const store = makeStore([makeItem()]);
    const result = handleShopifyWebhook(
      'orders/paid',
      { id: 9001, line_items: [{ product_id: 555, price: '150.00', quantity: 1 }] },
      store
    );
    assert.equal(result.recorded.length, 1);
    assert.equal(result.newlyFunded.length, 1);
    const item = store.get('pl-1')!;
    assert.equal(item.stage, 'funded');
    assert.equal(item.buyerFundsCollected, 150);
    assert.equal(item.fundsStatus, 'held');
    assert.deepEqual(item.paidOrderIds, ['9001']);
  });

  it('is idempotent: the same order twice records once', () => {
    const store = makeStore([makeItem()]);
    const order = { id: 9001, line_items: [{ product_id: 555, price: '150.00', quantity: 1 }] };
    handleShopifyWebhook('orders/paid', order, store);
    const second = handleShopifyWebhook('orders/paid', order, store);
    assert.equal(second.recorded.length, 0);
    assert.equal(store.get('pl-1')!.buyerFundsCollected, 150);
  });

  it('ignores products that are not in the pipeline', () => {
    const store = makeStore([makeItem()]);
    const result = handleShopifyWebhook(
      'orders/paid',
      { id: 9002, line_items: [{ product_id: 999, price: '10.00', quantity: 1 }] },
      store
    );
    assert.equal(result.recorded.length, 0);
    assert.equal(result.ignored.length, 1);
  });
});

describe('handleShopifyWebhook orders/cancelled', () => {
  it('refunds a pre-delivery item when its order is cancelled', () => {
    const store = makeStore([makeItem({ stage: 'funded', buyerFundsCollected: 150, fundsStatus: 'held' })]);
    const result = handleShopifyWebhook(
      'orders/cancelled',
      { id: 9001, name: '#1001', line_items: [{ product_id: 555 }] },
      store
    );
    assert.equal(result.refunded.length, 1);
    assert.equal(store.get('pl-1')!.stage, 'refunded');
  });

  it('does not refund an item whose delivery is already confirmed', () => {
    const store = makeStore([makeItem({ stage: 'delivered', buyerFundsCollected: 150, fundsStatus: 'held' })]);
    const result = handleShopifyWebhook(
      'orders/cancelled',
      { id: 9001, line_items: [{ product_id: 555 }] },
      store
    );
    assert.equal(result.refunded.length, 0);
    assert.equal(store.get('pl-1')!.stage, 'delivered');
  });
});
