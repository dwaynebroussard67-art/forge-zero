import crypto from 'node:crypto';
import type { PipelineStore } from '../src/lib/autopilot.ts';
import {
  recordBuyerPayment,
  refund,
  type PipelineItem,
} from '../src/lib/lifecycle.ts';

/**
 * Shopify webhook handling: paid orders record themselves as buyer payments.
 *
 * Security: every request is HMAC-verified against SHOPIFY_WEBHOOK_SECRET
 * before anything is recorded. Recording is idempotent per Shopify order ID,
 * so Shopify retries can never double-count a payment.
 */

export function verifyShopifySignature(
  rawBody: Buffer,
  hmacHeader: string | undefined,
  secret: string
): boolean {
  if (!hmacHeader || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(hmacHeader);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** "gid://shopify/Product/123" and 123 both normalize to "123". */
export function normalizeProductId(id: string | number | undefined | null): string {
  if (id === undefined || id === null) return '';
  return String(id).replace(/^gid:\/\/shopify\/Product\//, '').trim();
}

export interface OrderPayment {
  orderId: string;
  productId: string;
  amount: number;
}

interface ShopifyLineItem {
  product_id?: number | string;
  price?: string | number;
  quantity?: number;
}

interface ShopifyOrder {
  id?: number | string;
  name?: string;
  total_price?: string | number;
  line_items?: ShopifyLineItem[];
}

/** One payment per line item (line total = price x quantity). */
export function extractOrderPayments(order: ShopifyOrder): OrderPayment[] {
  const orderId = String(order.id ?? '').trim();
  if (!orderId) return [];
  const payments: OrderPayment[] = [];
  for (const li of order.line_items ?? []) {
    const productId = normalizeProductId(li.product_id);
    const price = Number(li.price ?? 0);
    const qty = Number(li.quantity ?? 1);
    if (!productId || !(price > 0)) continue;
    payments.push({ orderId, productId, amount: Math.round(price * qty * 100) / 100 });
  }
  return payments;
}

export interface WebhookResult {
  recorded: { itemId: string; title: string; amount: number }[];
  newlyFunded: PipelineItem[];
  refunded: { itemId: string; title: string }[];
  ignored: string[];
}

function findByProduct(store: PipelineStore, productId: string): PipelineItem | undefined {
  return store
    .all()
    .find((i) => normalizeProductId(i.shopifyProductId) === productId);
}

export function handleShopifyWebhook(
  topic: string,
  order: ShopifyOrder,
  store: PipelineStore
): WebhookResult {
  const result: WebhookResult = { recorded: [], newlyFunded: [], refunded: [], ignored: [] };

  if (topic === 'orders/paid') {
    for (const payment of extractOrderPayments(order)) {
      const item = findByProduct(store, payment.productId);
      if (!item) {
        result.ignored.push(`product ${payment.productId} not in pipeline`);
        continue;
      }
      item.paidOrderIds ??= [];
      if (item.paidOrderIds.includes(payment.orderId)) {
        result.ignored.push(`order ${payment.orderId} already recorded for ${item.title}`);
        continue;
      }
      const wasFunded = item.stage === 'funded';
      try {
        recordBuyerPayment(item, payment.amount);
      } catch (e) {
        // e.g. item already delivered/released — record the order ID anyway so
        // retries stop, but surface the problem.
        item.paidOrderIds.push(payment.orderId);
        store.save(item);
        result.ignored.push(`${item.title}: ${e instanceof Error ? e.message : String(e)}`);
        continue;
      }
      item.paidOrderIds.push(payment.orderId);
      store.save(item);
      result.recorded.push({ itemId: item.id, title: item.title, amount: payment.amount });
      if (!wasFunded && item.stage === 'funded') result.newlyFunded.push(item);
    }
    return result;
  }

  if (topic === 'orders/cancelled') {
    // Refund the pipeline item if delivery is not confirmed yet (rule 3).
    for (const li of order.line_items ?? []) {
      const item = findByProduct(store, normalizeProductId(li.product_id));
      if (!item) continue;
      try {
        refund(item, `Shopify order cancelled (${String(order.name ?? order.id ?? 'unknown')})`);
        store.save(item);
        result.refunded.push({ itemId: item.id, title: item.title });
      } catch {
        // Already delivered/released — the as-is sale stands; nothing to do.
        result.ignored.push(`${item.title}: already past refund window`);
      }
    }
    return result;
  }

  result.ignored.push(`unhandled topic: ${topic}`);
  return result;
}
