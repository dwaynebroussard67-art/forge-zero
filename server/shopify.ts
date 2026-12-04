import type { DealAuditResult, EnrichedOpportunity } from '../src/lib/arbitrage.ts';
import type { DraftResult } from '../src/lib/autopilot.ts';
import { AS_IS_CLAUSE } from '../src/lib/lifecycle.ts';

const API_VERSION = process.env.SHOPIFY_API_VERSION ?? '2026-10';

let cache: { token: string; expires: number } | null = null;

function base(): string {
  const shop = process.env.SHOPIFY_STORE;
  if (!shop) throw new Error('SHOPIFY_STORE is not set.');
  return `https://${shop}`;
}

async function getToken(): Promise<string> {
  if (process.env.SHOPIFY_ACCESS_TOKEN) return process.env.SHOPIFY_ACCESS_TOKEN;
  if (cache && Date.now() < cache.expires - 60_000) return cache.token;
  const id = process.env.SHOPIFY_CLIENT_ID;
  const secret = process.env.SHOPIFY_CLIENT_SECRET;
  if (!id || !secret) throw new Error('Shopify credentials are not set.');
  const res = await fetch(`${base()}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
  });
  if (!res.ok) throw new Error(`Shopify token request failed: HTTP ${res.status}`);
  const out = (await res.json()) as { access_token: string; expires_in?: number };
  cache = { token: out.access_token, expires: Date.now() + (out.expires_in ?? 86399) * 1000 };
  return cache.token;
}

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${base()}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await getToken() },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`Shopify HTTP ${res.status}`);
  const out = (await res.json()) as { data?: T; errors?: unknown };
  if (out.errors) throw new Error(`Shopify GraphQL errors: ${JSON.stringify(out.errors)}`);
  return out.data as T;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildListingHtml(opp: EnrichedOpportunity, audit: DealAuditResult): string {
  return [
    `<p><strong>PRE-ORDER.</strong> This item is not in our stock yet. We order it from the supplier once enough pre-orders are paid for. Estimated delivery will be confirmed by email.</p>`,
    `<p>${esc(audit.demandNotes)}</p>`,
    `<pre>${esc(AS_IS_CLAUSE)}</pre>`,
  ].join('\n');
}

/**
 * Subscribe this app to orders/paid (+ orders/cancelled) webhooks pointing at
 * our /api/webhooks/shopify endpoint. One-time setup; safe to re-run (Shopify
 * returns an error if an identical subscription already exists).
 */
export async function registerOrderWebhook(appUrl: string): Promise<{ id: string; topic: string }> {
  const callbackUrl = `${appUrl.replace(/\/$/, '')}/api/webhooks/shopify`;
  const created = await gql<{
    webhookSubscriptionCreate: {
      webhookSubscription: { id: string; topic: string; callbackUrl: string } | null;
      userErrors: { field: string[]; message: string }[];
    };
  }>(
    `mutation($topic: WebhookSubscriptionTopic!, $callbackUrl: URL!) {
      webhookSubscriptionCreate(topic: $topic, webhookSubscription: { callbackUrl: $callbackUrl, format: "JSON" }) {
        webhookSubscription { id topic callbackUrl }
        userErrors { field message }
      }
    }`,
    { topic: 'ORDERS_PAID', callbackUrl }
  );
  const sub = created.webhookSubscriptionCreate.webhookSubscription;
  const errs = created.webhookSubscriptionCreate.userErrors;
  if (errs.length || !sub) {
    throw new Error(`webhookSubscriptionCreate failed: ${JSON.stringify(errs)}`);
  }
  return { id: sub.id, topic: sub.topic };
}

/** Creates a DRAFT only. There is no publish code here: you publish in Shopify Admin. */
export async function createDraftPreorder(
  opp: EnrichedOpportunity,
  audit: DealAuditResult
): Promise<DraftResult> {
  const title = audit.suggestedListingTitle || opp.title;
  const created = await gql<{
    productCreate: {
      product: { id: string; handle: string; status: string; variants: { nodes: { id: string }[] } } | null;
      userErrors: unknown[];
    };
  }>(
    `mutation($product: ProductCreateInput!) {
      productCreate(product: $product) {
        product { id handle status variants(first: 1) { nodes { id } } }
        userErrors { field message }
      }
    }`,
    { product: { title, status: 'DRAFT', descriptionHtml: buildListingHtml(opp, audit) } }
  );
  const p = created.productCreate.product;
  if (created.productCreate.userErrors.length || !p) {
    throw new Error(`productCreate failed: ${JSON.stringify(created.productCreate.userErrors)}`);
  }
  if (p.status !== 'DRAFT') throw new Error(`Product came back ${p.status}, expected DRAFT: ${p.id}`);

  const upd = await gql<{ productVariantsBulkUpdate: { userErrors: unknown[] } }>(
    `mutation($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
      productVariantsBulkUpdate(productId: $productId, variants: $variants) {
        userErrors { field message }
      }
    }`,
    { productId: p.id, variants: [{ id: p.variants.nodes[0].id, price: opp.targetPrice.toFixed(2) }] }
  );
  if (upd.productVariantsBulkUpdate.userErrors.length) {
    throw new Error(`price update failed: ${JSON.stringify(upd.productVariantsBulkUpdate.userErrors)}`);
  }
  return { productId: p.id, handle: p.handle };
}
