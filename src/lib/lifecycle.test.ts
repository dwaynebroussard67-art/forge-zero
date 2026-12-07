import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RuleViolation, approveAndMarkOrdered, confirmDelivery, markLive, markShipped,
  recordBuyerPayment, refund, releaseFunds, type PipelineItem,
} from './lifecycle';

function item(): PipelineItem {
  return {
    id: 'x', key: 'k', title: 'T', stage: 'drafted', createdAt: '', updatedAt: '',
    sourceMarket: 'Best Buy', sourcePrice: 100, targetPrice: 150, quantity: 1,
    supplierUpfrontNeeded: 100, expectedNetProfit: 30, roiPct: 30, auditSummary: '', riskFlags: [],
    buyerFundsCollected: 0, fundsStatus: 'none',
    checks: { disclosedPreOrder: true, verifiedSupplierStock: true, ringFencedAccount: true },
    history: [],
  };
}

test('happy path: money is only released after confirmed delivery', () => {
  const i = item();
  markLive(i);
  recordBuyerPayment(i, 100);
  assert.equal(i.stage, 'funded');
  assert.equal(i.fundsStatus, 'held');
  approveAndMarkOrdered(i, 'Dwayne', 'ORD-1');
  markShipped(i, { carrier: 'UPS', number: '1Z' });
  assert.throws(() => releaseFunds(i), RuleViolation); // still shipped
  confirmDelivery(i, 'carrier', 0);
  releaseFunds(i);
  assert.equal(i.fundsStatus, 'released');
});

test('cannot order without funding, checks, or named approval', () => {
  const i = item(); markLive(i); recordBuyerPayment(i, 50);
  assert.throws(() => approveAndMarkOrdered(i, 'D', 'R'), RuleViolation); // not funded
  recordBuyerPayment(i, 50);
  i.checks.ringFencedAccount = false;
  assert.throws(() => approveAndMarkOrdered(i, 'D', 'R'), RuleViolation); // checks
  i.checks.ringFencedAccount = true;
  assert.throws(() => approveAndMarkOrdered(i, '', 'R'), RuleViolation); // no approver
});

test('hold window after delivery keeps funds held', () => {
  const i = item(); markLive(i); recordBuyerPayment(i, 100);
  approveAndMarkOrdered(i, 'D', 'R'); markShipped(i, { carrier: 'UPS', number: '1' });
  const t0 = new Date('2026-12-10T00:00:00Z');
  confirmDelivery(i, 'carrier', 3, t0);
  assert.throws(() => releaseFunds(i, new Date('2026-12-11T00:00:00Z')), RuleViolation);
  releaseFunds(i, new Date('2026-12-14T00:00:00Z'));
  assert.equal(i.stage, 'released');
});

test('refund allowed before delivery, blocked after', () => {
  const a = item(); markLive(a); recordBuyerPayment(a, 100);
  refund(a, 'supplier out of stock');
  assert.equal(a.fundsStatus, 'refunded');
  const b = item(); markLive(b); recordBuyerPayment(b, 100);
  approveAndMarkOrdered(b, 'D', 'R'); markShipped(b, { carrier: 'UPS', number: '1' });
  confirmDelivery(b, 'carrier');
  assert.throws(() => refund(b, 'x'), RuleViolation);
});
