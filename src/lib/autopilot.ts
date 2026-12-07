import {
  enrichOpportunity,
  type ArbitrageOpportunity,
  type DealAuditResult,
  type EnrichedOpportunity,
  type ScanProfile,
} from './arbitrage';
import {
  confirmDelivery,
  releaseFunds,
  type PipelineItem,
  type TrackingInfo,
} from './lifecycle';

export interface PipelineStore {
  all(): PipelineItem[];
  get(id: string): PipelineItem | undefined;
  save(item: PipelineItem): void;
}

export type DeliveryState = 'delivered' | 'in_transit' | 'exception' | 'unknown';

/** Plug a real tracking API in here. Must never guess "delivered". */
export interface DeliveryProvider {
  status(tracking: TrackingInfo): Promise<DeliveryState>;
}

export interface DraftResult {
  productId: string;
  handle: string;
}

export interface AutopilotDeps {
  scan(profile: ScanProfile): Promise<ArbitrageOpportunity[]>;
  audit(opp: EnrichedOpportunity): Promise<DealAuditResult>;
  createDraft(opp: EnrichedOpportunity, audit: DealAuditResult): Promise<DraftResult>;
  delivery: DeliveryProvider;
  store: PipelineStore;
  now?: () => Date;
}

export interface CycleLimits {
  maxNewDraftsPerCycle: number;
  maxOpenItems: number;
  holdDaysAfterDelivery: number;
}

export const DEFAULT_LIMITS: CycleLimits = {
  maxNewDraftsPerCycle: 5,
  maxOpenItems: 25,
  holdDaysAfterDelivery: 0,
};

export interface CycleReport {
  scanned: number;
  passedCriteria: number;
  drafted: string[];
  skipped: { title: string; reason: string }[];
  deliveriesConfirmed: string[];
  fundsReleased: string[];
  errors: string[];
}

export function dedupeKey(opp: Pick<ArbitrageOpportunity, 'sku' | 'title' | 'sourceMarket'>): string {
  const base = (opp.sku?.trim() || opp.title).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `${base}@${opp.sourceMarket.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

/** Why a deal fails the profit criteria, or null if it passes. */
export function failsCriteria(opp: EnrichedOpportunity, profile: ScanProfile): string | null {
  const m = opp.metrics;
  if (profile.maxBuyPrice > 0 && opp.sourcePrice > profile.maxBuyPrice) return 'above max buy price';
  if (m.roiPct < profile.minRoiPct) return `ROI ${m.roiPct}% below ${profile.minRoiPct}%`;
  if (m.netProfit < profile.minNetProfit) return `net profit ${m.netProfit} below ${profile.minNetProfit}`;
  if (m.dealGrade === 'Pass') return 'deal grade Pass';
  if (opp.demandVelocity === 'Low') return 'low demand velocity';
  return null;
}

export function failsAudit(opp: EnrichedOpportunity, audit: DealAuditResult): string | null {
  if (audit.recommendedMaxBuy !== null && audit.recommendedMaxBuy < opp.sourcePrice) {
    return `audit max buy ${audit.recommendedMaxBuy} is below source price ${opp.sourcePrice}`;
  }
  return null;
}

const OPEN: PipelineItem['stage'][] = ['found', 'drafted', 'live', 'funded', 'ordered', 'shipped'];

export async function runCycle(
  profiles: ScanProfile[],
  deps: AutopilotDeps,
  limits: CycleLimits = DEFAULT_LIMITS
): Promise<CycleReport> {
  const now = deps.now ?? (() => new Date());
  const report: CycleReport = {
    scanned: 0,
    passedCriteria: 0,
    drafted: [],
    skipped: [],
    deliveriesConfirmed: [],
    fundsReleased: [],
    errors: [],
  };

  // 1) Delivery checks first, so money moves only on confirmed deliveries.
  for (const item of deps.store.all()) {
    try {
      if (item.stage === 'shipped' && item.tracking) {
        const st = await deps.delivery.status(item.tracking);
        if (st === 'delivered') {
          confirmDelivery(item, 'carrier', limits.holdDaysAfterDelivery, now());
          deps.store.save(item);
          report.deliveriesConfirmed.push(item.title);
        }
      }
      if (item.stage === 'delivered') {
        releaseFunds(item, now());
        deps.store.save(item);
        report.fundsReleased.push(item.title);
      }
    } catch (e) {
      // A held release (hold window not over) is normal, not an error.
      const msg = e instanceof Error ? e.message : String(e);
      if (!msg.startsWith('Funds are held until')) report.errors.push(`${item.title}: ${msg}`);
    }
  }

  // 2) Find new deals.
  const seen = new Set(deps.store.all().map((i) => i.key));
  let openCount = deps.store.all().filter((i) => OPEN.includes(i.stage)).length;

  for (const profile of profiles.filter((p) => p.active)) {
    if (report.drafted.length >= limits.maxNewDraftsPerCycle || openCount >= limits.maxOpenItems) break;
    let found: ArbitrageOpportunity[] = [];
    try {
      found = await deps.scan(profile);
    } catch (e) {
      report.errors.push(`scan "${profile.name}": ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    report.scanned += found.length;

    for (const raw of found) {
      if (report.drafted.length >= limits.maxNewDraftsPerCycle || openCount >= limits.maxOpenItems) break;
      const opp = enrichOpportunity(raw);
      const key = dedupeKey(opp);
      if (seen.has(key)) {
        report.skipped.push({ title: opp.title, reason: 'already in pipeline' });
        continue;
      }
      const why = failsCriteria(opp, profile);
      if (why) {
        report.skipped.push({ title: opp.title, reason: why });
        continue;
      }
      report.passedCriteria += 1;
      try {
        const audit = await deps.audit(opp);
        const auditFail = failsAudit(opp, audit);
        if (auditFail) {
          report.skipped.push({ title: opp.title, reason: auditFail });
          continue;
        }
        const draft = await deps.createDraft(opp, audit);
        const at = now().toISOString();
        const qty = 1;
        const item: PipelineItem = {
          id: `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          key,
          title: opp.title,
          stage: 'drafted',
          createdAt: at,
          updatedAt: at,
          sourceMarket: opp.sourceMarket,
          sourcePrice: opp.sourcePrice,
          sourceUrl: opp.sourceUrl,
          targetPrice: opp.targetPrice,
          quantity: qty,
          supplierUpfrontNeeded: Math.round(opp.sourcePrice * qty * 100) / 100,
          expectedNetProfit: opp.metrics.netProfit,
          roiPct: opp.metrics.roiPct,
          auditSummary: audit.summary,
          riskFlags: audit.riskFlags,
          shopifyProductId: draft.productId,
          shopifyHandle: draft.handle,
          buyerFundsCollected: 0,
          fundsStatus: 'none',
          checks: { disclosedPreOrder: true, verifiedSupplierStock: false, ringFencedAccount: false },
          history: [{ at, event: 'Found, audited, and Shopify DRAFT pre-order created.' }],
        };
        deps.store.save(item);
        seen.add(key);
        openCount += 1;
        report.drafted.push(opp.title);
      } catch (e) {
        report.errors.push(`${opp.title}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  return report;
}
