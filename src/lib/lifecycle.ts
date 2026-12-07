/**
 * Pipeline lifecycle for an automated pre-order deal.
 *
 * Hard rules enforced in code (not just in policy text):
 *  1. Buyer money stays HELD until delivery is CONFIRMED.
 *  2. The supplier order cannot be placed until buyer funds cover it, all
 *     three buyer-protection checks are done, AND a human approves it.
 *  3. Funds are RELEASED only after confirmed delivery (plus an optional hold).
 *  4. Before delivery is confirmed, a refund is always possible.
 */

export type PipelineStage =
  | 'found' // passed scan + criteria + audit
  | 'drafted' // Shopify DRAFT pre-order created, waiting for your review
  | 'live' // you published it; collecting buyer payments
  | 'funded' // buyer funds cover the supplier outlay
  | 'ordered' // you approved and placed the supplier order
  | 'shipped' // tracking number attached
  | 'delivered' // delivery confirmed
  | 'released' // money is yours
  | 'refunded'
  | 'rejected';

export type FundsStatus = 'none' | 'held' | 'released' | 'refunded';

export interface ProtectionChecks {
  disclosedPreOrder: boolean;
  verifiedSupplierStock: boolean;
  ringFencedAccount: boolean;
}

export interface TrackingInfo {
  carrier: string;
  number: string;
}

export interface PipelineItem {
  id: string;
  key: string; // dedupe key (sku or normalized title + source)
  title: string;
  stage: PipelineStage;
  createdAt: string;
  updatedAt: string;
  sourceMarket: string;
  sourcePrice: number;
  sourceUrl?: string;
  targetPrice: number;
  quantity: number;
  supplierUpfrontNeeded: number;
  expectedNetProfit: number;
  roiPct: number;
  auditSummary: string;
  riskFlags: string[];
  shopifyProductId?: string;
  shopifyHandle?: string;
  buyerFundsCollected: number;
  fundsStatus: FundsStatus;
  /** Shopify order IDs already recorded as buyer payments (webhook idempotency). */
  paidOrderIds?: string[];
  checks: ProtectionChecks;
  orderApprovedBy?: string;
  orderApprovedAt?: string;
  supplierOrderRef?: string;
  tracking?: TrackingInfo;
  deliveryConfirmedAt?: string;
  deliveryEvidence?: 'carrier' | 'manual';
  releaseAfter?: string;
  releasedAt?: string;
  history: { at: string; event: string }[];
}

export class RuleViolation extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuleViolation';
  }
}

function log(item: PipelineItem, event: string, at: Date): void {
  const iso = at.toISOString();
  item.updatedAt = iso;
  item.history.push({ at: iso, event });
}

function need(item: PipelineItem, stages: PipelineStage[], action: string): void {
  if (!stages.includes(item.stage)) {
    throw new RuleViolation(
      `Cannot ${action} while item is "${item.stage}" (needs: ${stages.join(' or ')}).`
    );
  }
}

export function markLive(item: PipelineItem, at = new Date()): PipelineItem {
  need(item, ['drafted'], 'go live');
  item.stage = 'live';
  log(item, 'Published by owner. Collecting buyer payments.', at);
  return item;
}

/** Record buyer money coming in. Money is HELD, never released here. */
export function recordBuyerPayment(item: PipelineItem, amount: number, at = new Date()): PipelineItem {
  need(item, ['live', 'funded'], 'record a buyer payment');
  if (!(amount > 0)) throw new RuleViolation('Payment amount must be above 0.');
  item.buyerFundsCollected = Math.round((item.buyerFundsCollected + amount) * 100) / 100;
  item.fundsStatus = 'held';
  log(item, `Buyer payment recorded: ${amount.toFixed(2)} (held).`, at);
  if (item.stage === 'live' && item.buyerFundsCollected >= item.supplierUpfrontNeeded) {
    item.stage = 'funded';
    log(item, 'Fully funded. Waiting for your approval to place the supplier order.', at);
  }
  return item;
}

export function approveAndMarkOrdered(
  item: PipelineItem,
  approvedBy: string,
  supplierOrderRef: string,
  at = new Date()
): PipelineItem {
  need(item, ['funded'], 'place the supplier order');
  if (!approvedBy.trim()) throw new RuleViolation('A named human approval is required.');
  if (!supplierOrderRef.trim()) throw new RuleViolation('Supplier order reference is required.');
  const c = item.checks;
  if (!(c.disclosedPreOrder && c.verifiedSupplierStock && c.ringFencedAccount)) {
    throw new RuleViolation(
      'All 3 protection checks (pre-order disclosure, verified supplier stock, separate holding account) must be done first.'
    );
  }
  if (item.buyerFundsCollected < item.supplierUpfrontNeeded) {
    throw new RuleViolation('Buyer funds do not cover the supplier order yet.');
  }
  item.stage = 'ordered';
  item.orderApprovedBy = approvedBy.trim();
  item.orderApprovedAt = at.toISOString();
  item.supplierOrderRef = supplierOrderRef.trim();
  log(item, `Supplier order placed (ref ${item.supplierOrderRef}), approved by ${item.orderApprovedBy}.`, at);
  return item;
}

export function markShipped(item: PipelineItem, tracking: TrackingInfo, at = new Date()): PipelineItem {
  need(item, ['ordered'], 'mark shipped');
  if (!tracking.number.trim()) throw new RuleViolation('A tracking number is required.');
  item.tracking = { carrier: tracking.carrier.trim(), number: tracking.number.trim() };
  item.stage = 'shipped';
  log(item, `Shipped: ${item.tracking.carrier} ${item.tracking.number}.`, at);
  return item;
}

export function confirmDelivery(
  item: PipelineItem,
  evidence: 'carrier' | 'manual',
  holdDaysAfterDelivery = 0,
  at = new Date()
): PipelineItem {
  need(item, ['shipped'], 'confirm delivery');
  item.stage = 'delivered';
  item.deliveryConfirmedAt = at.toISOString();
  item.deliveryEvidence = evidence;
  const release = new Date(at.getTime() + Math.max(0, holdDaysAfterDelivery) * 86_400_000);
  item.releaseAfter = release.toISOString();
  log(item, `Delivery confirmed (${evidence}). Sold as-is from this point.`, at);
  return item;
}

/** The ONLY way money becomes yours: delivery confirmed, and any hold elapsed. */
export function releaseFunds(item: PipelineItem, at = new Date()): PipelineItem {
  need(item, ['delivered'], 'release funds');
  if (!item.deliveryConfirmedAt) throw new RuleViolation('No confirmed delivery on record.');
  if (item.releaseAfter && at.getTime() < new Date(item.releaseAfter).getTime()) {
    throw new RuleViolation(`Funds are held until ${item.releaseAfter}.`);
  }
  item.stage = 'released';
  item.fundsStatus = 'released';
  item.releasedAt = at.toISOString();
  log(item, `Funds released: ${item.buyerFundsCollected.toFixed(2)}.`, at);
  return item;
}

/** Before delivery is confirmed, a refund is always allowed. */
export function refund(item: PipelineItem, reason: string, at = new Date()): PipelineItem {
  need(item, ['drafted', 'live', 'funded', 'ordered', 'shipped'], 'refund');
  item.stage = 'refunded';
  item.fundsStatus = item.buyerFundsCollected > 0 ? 'refunded' : 'none';
  log(item, `Refunded in full (${reason}).`, at);
  return item;
}

export function reject(item: PipelineItem, reason: string, at = new Date()): PipelineItem {
  need(item, ['found', 'drafted'], 'reject');
  item.stage = 'rejected';
  log(item, `Rejected: ${reason}`, at);
  return item;
}

/** Text added to the buyer agreement and the Shopify listing. */
export const AS_IS_CLAUSE = [
  `5. DELIVERY CONFIRMATION & AS-IS SALE`,
  `- Your payment is held until delivery is confirmed by carrier tracking.`,
  `- Once delivery is confirmed, the item is sold AS-IS and the sale is final, except where the law gives you rights that cannot be waived (for example, an item that was never delivered, is not what was described, or is counterfeit).`,
  `- Before delivery is confirmed, the 100% refund guarantee in section 4 applies.`,
].join('\n');
