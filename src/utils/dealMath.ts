import { AS_IS_CLAUSE } from '../lib/lifecycle';
import {
  BuyerFundingProgress,
  BuyerRecord,
  Deal,
  DealFinancials,
  DealMathResult,
  LegalAgreementConfig,
  PaymentMethodId,
  PaymentMethodPreset,
  TimelineEvent,
} from '../types/deal';

export const PAYMENT_METHOD_PRESETS: Record<PaymentMethodId, PaymentMethodPreset> = {
  direct_wire: {
    id: 'direct_wire',
    label: 'Varo / Bank Transfer / Zelle / Cash (0%)',
    feePercent: 0,
    fixedFeePerTx: 0,
    payoutHoldDays: 0,
    note: 'Instant cleared cash, $0 processor fee per loop. Best for $0-capital deals.',
  },
  escrow: {
    id: 'escrow',
    label: 'Escrow / Pass-Through Invoice (1.5%)',
    feePercent: 1.5,
    fixedFeePerTx: 0,
    payoutHoldDays: 1,
    note: 'Low fee with buyer trust protection; clears within 1 business day.',
  },
  card_stripe: {
    id: 'card_stripe',
    label: 'Cash App Business / Card Link (2.9%)',
    feePercent: 2.9,
    fixedFeePerTx: 0.3,
    payoutHoldDays: 3,
    note: 'Convenient for buyers, but adjust fee % to match your processor and wait out any hold.',
  },
  marketplace: {
    id: 'marketplace',
    label: 'PayPal / New Seller Hold (3.5%)',
    feePercent: 3.49,
    fixedFeePerTx: 0.49,
    payoutHoldDays: 7,
    note: 'High risk of a 7-day reserve hold — do not pay supplier until payout clears.',
  },
};

export function roundCents(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNeg = safe < -0.004;
  const absFormatted = Math.abs(safe).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return isNeg ? `-$${absFormatted}` : `$${absFormatted}`;
}

export function formatPercent(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '0.0%';
  return `${value.toFixed(decimals)}%`;
}

export function calculateDealMath(input: DealFinancials): DealMathResult {
  const unitCost = Math.max(0, Number(input.unitCost) || 0);
  const quantity = Math.max(1, Math.round(Number(input.quantity) || 1));
  const supplierShipping = Math.max(0, Number(input.supplierShipping) || 0);
  const otherFixedCosts = Math.max(0, Number(input.otherFixedCosts) || 0);
  const unitSellPrice = Math.max(0, Number(input.unitSellPrice) || 0);
  const buyerDepositPercent = clamp(Number(input.buyerDepositPercent) || 0, 0, 100);
  const supplierDepositPercent = clamp(Number(input.supplierDepositPercent) || 0, 0, 100);
  const feeRate = clamp(Number(input.feePercent) || 0, 0, 50) / 100;
  const fixedFeePerTx = Math.max(0, Number(input.fixedFeePerTx) || 0);
  const payoutHoldDays = Math.max(0, Math.round(Number(input.payoutHoldDays) || 0));
  const supplierPaymentDay = Math.max(0, Math.round(Number(input.supplierPaymentDay) || 0));
  const deliveryDay = Math.max(
    supplierPaymentDay + 1,
    Math.round(Number(input.deliveryDay) || supplierPaymentDay + 5)
  );
  const targetBuyerCount = Math.max(1, Math.min(quantity, Math.round(Number(input.targetBuyerCount) || 1)));

  const totalProductCost = roundCents(unitCost * quantity);
  const totalSupplierOutlay = roundCents(totalProductCost + supplierShipping + otherFixedCosts);
  const supplierUpfrontOutlay = roundCents(totalSupplierOutlay * (supplierDepositPercent / 100));
  const supplierDeliveryOutlay = roundCents(totalSupplierOutlay - supplierUpfrontOutlay);

  const grossRevenue = roundCents(unitSellPrice * quantity);
  const grossUpfrontFromBuyers = roundCents(grossRevenue * (buyerDepositPercent / 100));
  const grossDeliveryFromBuyers = roundCents(grossRevenue - grossUpfrontFromBuyers);

  const upfrontTxCount = buyerDepositPercent > 0 ? targetBuyerCount : 0;
  const deliveryTxCount = buyerDepositPercent < 100 ? targetBuyerCount : 0;

  const upfrontPaymentFees = roundCents(
    grossUpfrontFromBuyers * feeRate + upfrontTxCount * fixedFeePerTx
  );
  const deliveryPaymentFees = roundCents(
    grossDeliveryFromBuyers * feeRate + deliveryTxCount * fixedFeePerTx
  );
  const totalPaymentFees = roundCents(upfrontPaymentFees + deliveryPaymentFees);

  const clearedUpfrontCash = roundCents(Math.max(0, grossUpfrontFromBuyers - upfrontPaymentFees));
  const clearedDeliveryCash = roundCents(Math.max(0, grossDeliveryFromBuyers - deliveryPaymentFees));
  const netRevenueAfterFees = roundCents(clearedUpfrontCash + clearedDeliveryCash);

  const upfrontShortfall = roundCents(Math.max(0, supplierUpfrontOutlay - clearedUpfrontCash));

  // Build chronological cash-flow ledger starting strictly at $0.00
  interface RawEvent {
    id: string;
    day: number;
    priority: number; // inflows clear before outflows on the exact same day
    label: string;
    detail: string;
    type: TimelineEvent['type'];
    amount: number;
  }

  const rawEvents: RawEvent[] = [
    {
      id: 'start',
      day: 0,
      priority: 0,
      label: 'Starting Cash Balance',
      detail: 'Hard $0.00 constraint — zero personal money allowed',
      type: 'start',
      amount: 0,
    },
  ];

  if (grossUpfrontFromBuyers > 0 && payoutHoldDays > 0) {
    rawEvents.push({
      id: 'buyer-collect-hold',
      day: 0,
      priority: 1,
      label: 'Buyer Upfront Collected (In Processor Hold)',
      detail: `${formatCurrency(grossUpfrontFromBuyers)} paid by buyers; held ${payoutHoldDays}d before clearing`,
      type: 'hold',
      amount: 0,
    });
  }

  if (clearedUpfrontCash > 0) {
    rawEvents.push({
      id: 'buyer-upfront-clear',
      day: payoutHoldDays,
      priority: 2,
      label:
        buyerDepositPercent === 100
          ? 'Buyer Full Payments Cleared'
          : `Buyer ${buyerDepositPercent}% Deposits Cleared`,
      detail:
        upfrontPaymentFees > 0
          ? `${formatCurrency(grossUpfrontFromBuyers)} gross minus ${formatCurrency(upfrontPaymentFees)} fees`
          : `100% of ${formatCurrency(grossUpfrontFromBuyers)} cleared with $0 fees`,
      type: 'inflow',
      amount: clearedUpfrontCash,
    });
  }

  if (supplierUpfrontOutlay > 0) {
    rawEvents.push({
      id: 'supplier-upfront-pay',
      day: supplierPaymentDay,
      priority: 3,
      label:
        supplierDepositPercent === 100
          ? 'Buy Product From Supplier'
          : `Pay Supplier ${supplierDepositPercent}% Deposit`,
      detail: `Paid strictly out of cleared buyer cash (${quantity} units + freight)`,
      type: 'outflow',
      amount: -supplierUpfrontOutlay,
    });
  }

  if (clearedDeliveryCash > 0) {
    rawEvents.push({
      id: 'buyer-delivery-clear',
      day: deliveryDay,
      priority: 4,
      label: `Buyer Remaining ${roundCents(100 - buyerDepositPercent)}% Balance Cleared`,
      detail:
        deliveryPaymentFees > 0
          ? `${formatCurrency(grossDeliveryFromBuyers)} gross minus ${formatCurrency(deliveryPaymentFees)} fees`
          : `Final buyer payments received on delivery`,
      type: 'inflow',
      amount: clearedDeliveryCash,
    });
  }

  if (supplierDeliveryOutlay > 0) {
    rawEvents.push({
      id: 'supplier-delivery-pay',
      day: deliveryDay,
      priority: 5,
      label: `Pay Supplier Remaining ${roundCents(100 - supplierDepositPercent)}% Balance`,
      detail: 'Final supplier settlement on shipment/delivery',
      type: 'outflow',
      amount: -supplierDeliveryOutlay,
    });
  }

  rawEvents.sort((a, b) => a.day - b.day || a.priority - b.priority);

  let running = 0;
  let minCashDuringDeal = 0;
  const timeline: TimelineEvent[] = rawEvents.map((ev) => {
    running = roundCents(running + ev.amount);
    if (running < minCashDuringDeal) {
      minCashDuringDeal = running;
    }
    return {
      id: ev.id,
      day: ev.day,
      label: ev.label,
      detail: ev.detail,
      type: ev.type,
      amount: ev.amount,
      runningBalance: running,
      isShortfall: running < -0.004,
    };
  });

  const ownCashRequired = roundCents(Math.max(0, -minCashDuringDeal));
  const netProfit = roundCents(netRevenueAfterFees - totalSupplierOutlay);
  const profitPerUnit = roundCents(netProfit / quantity);
  const profitMarginPct = grossRevenue > 0 ? roundCents((netProfit / grossRevenue) * 100) : 0;
  const buyerCoverageRatio =
    supplierUpfrontOutlay > 0 ? roundCents(clearedUpfrontCash / supplierUpfrontOutlay) : 1;

  const hasTimingGap =
    supplierUpfrontOutlay > 0 && clearedUpfrontCash > 0 && payoutHoldDays > supplierPaymentDay;
  const hasAmountShortfall = upfrontShortfall > 0.004;

  const isZeroCapitalViable =
    ownCashRequired <= 0.004 && !hasAmountShortfall && !hasTimingGap && netProfit > 0;

  // Minimum upfront deposit % needed so clearedUpfrontCash >= supplierUpfrontOutlay
  let minDepositPercentRequired: number | null = null;
  if (supplierUpfrontOutlay === 0) {
    minDepositPercentRequired = 0;
  } else if (grossRevenue > 0 && 1 - feeRate > 0) {
    const grossNeededUpfront = (supplierUpfrontOutlay + targetBuyerCount * fixedFeePerTx) / (1 - feeRate);
    const pct = (grossNeededUpfront / grossRevenue) * 100;
    if (pct <= 100) {
      minDepositPercentRequired = roundCents(Math.ceil(pct * 10) / 10);
    } else {
      minDepositPercentRequired = null; // Impossible without raising price or lowering cost
    }
  }

  // Minimum unit sell price so that at current buyerDepositPercent (or 100% if currently 0), upfront covers supplier
  const effectiveDepositRate = buyerDepositPercent > 0 ? buyerDepositPercent / 100 : 1;
  const denom = quantity * effectiveDepositRate * (1 - feeRate);
  const minSellPriceForZeroCapital =
    denom > 0
      ? roundCents(
          Math.ceil(((supplierUpfrontOutlay + targetBuyerCount * fixedFeePerTx) / denom) * 100) / 100
        )
      : 0;

  // How many prepaid units (at current deposit %) unlock the full supplier upfront cost
  const netPerUnitUpfront =
    quantity > 0
      ? (unitSellPrice * (buyerDepositPercent / 100) * (1 - feeRate)) -
        ((targetBuyerCount * fixedFeePerTx) / quantity)
      : 0;
  const minUnitsPrepaidToFundSupplier =
    supplierUpfrontOutlay <= 0
      ? 0
      : netPerUnitUpfront > 0
      ? Math.ceil(supplierUpfrontOutlay / netPerUnitUpfront)
      : quantity;

  const warnings: string[] = [];
  if (hasTimingGap) {
    warnings.push(
      `Timing gap: Buyer funds clear on Day ${payoutHoldDays}, but supplier payment is set for Day ${supplierPaymentDay}. Wait until Day ${payoutHoldDays} to pay supplier or collect via instant wire/Zelle.`
    );
  }
  if (hasAmountShortfall) {
    if (minDepositPercentRequired !== null) {
      warnings.push(
        `Upfront shortfall of ${formatCurrency(upfrontShortfall)}: Raise buyer upfront deposit to at least ${minDepositPercentRequired}% (or sell at ${formatCurrency(minSellPriceForZeroCapital)}/unit) so buyer cash covers 100% of supplier cost.`
      );
    } else {
      warnings.push(
        `Price too low for $0 capital: Even at 100% upfront deposit, net buyer cash falls short of supplier cost. Raise unit price above ${formatCurrency(minSellPriceForZeroCapital)} or cut supplier cost.`
      );
    }
  }
  if (netProfit <= 0) {
    warnings.push(
      `No profit margin: Net return after supplier cost and fees is ${formatCurrency(netProfit)}. Increase sell price or lower unit cost.`
    );
  }

  return {
    totalProductCost,
    totalSupplierOutlay,
    supplierUpfrontOutlay,
    supplierDeliveryOutlay,
    grossRevenue,
    totalPaymentFees,
    netRevenueAfterFees,
    grossUpfrontFromBuyers,
    upfrontPaymentFees,
    clearedUpfrontCash,
    clearedDeliveryCash,
    upfrontShortfall,
    minCashDuringDeal,
    ownCashRequired,
    netProfit,
    profitPerUnit,
    profitMarginPct,
    buyerCoverageRatio,
    hasTimingGap,
    hasAmountShortfall,
    isZeroCapitalViable,
    minDepositPercentRequired,
    minSellPriceForZeroCapital,
    minUnitsPrepaidToFundSupplier,
    timeline,
    warnings,
  };
}

export function solveForZeroCapital(input: DealFinancials): DealFinancials {
  const next: DealFinancials = { ...input };

  // Step 1: Eliminate any payout-hold timing gap
  if (next.supplierPaymentDay < next.payoutHoldDays) {
    next.supplierPaymentDay = next.payoutHoldDays;
  }
  if (next.deliveryDay <= next.supplierPaymentDay) {
    next.deliveryDay = next.supplierPaymentDay + 5;
  }

  let check = calculateDealMath(next);
  if (check.isZeroCapitalViable) {
    return next;
  }

  // Step 2: If raising deposit % alone makes it $0-capital viable and profitable, do that
  if (check.minDepositPercentRequired !== null && check.netProfit > 0) {
    next.buyerDepositPercent = clamp(Math.ceil(check.minDepositPercentRequired), 0, 100);
    check = calculateDealMath(next);
    if (check.isZeroCapitalViable) {
      return next;
    }
  }

  // Step 3: Set buyer deposit to 100% upfront (full prepayment) and re-check
  next.buyerDepositPercent = 100;
  check = calculateDealMath(next);
  if (check.isZeroCapitalViable) {
    return next;
  }

  // Step 4: If price is still below cost + fees, raise unitSellPrice to achieve a healthy 25% margin
  const feeRate = clamp(next.feePercent, 0, 50) / 100;
  const landedPerUnit =
    (check.totalSupplierOutlay + next.targetBuyerCount * next.fixedFeePerTx) /
    Math.max(1, next.quantity);
  const breakEvenPrice = landedPerUnit / Math.max(0.1, 1 - feeRate);
  next.unitSellPrice = roundCents(Math.ceil(breakEvenPrice * 1.25));

  return next;
}

export function calculateBuyerFundingProgress(
  buyers: BuyerRecord[],
  financials: DealFinancials
): BuyerFundingProgress {
  const math = calculateDealMath(financials);
  const feeRate = clamp(financials.feePercent, 0, 50) / 100;
  const fixedFeePerTx = Math.max(0, financials.fixedFeePerTx);

  let paidBuyersCount = 0;
  let committedBuyersCount = 0;
  let leadBuyersCount = 0;
  let unitsRequested = 0;
  let grossCashCollected = 0;
  let estimatedFeesOnCollected = 0;
  let committedPipelineGross = 0;

  for (const buyer of buyers) {
    unitsRequested += Math.max(0, buyer.units);
    const totalBuyerValue = roundCents(buyer.units * buyer.agreedUnitPrice);

    if (buyer.status === 'paid_full' || buyer.status === 'deposit_paid') {
      paidBuyersCount += 1;
      const paid = Math.max(0, buyer.amountPaid);
      grossCashCollected = roundCents(grossCashCollected + paid);
      if (paid > 0) {
        const fee = roundCents(paid * feeRate + fixedFeePerTx);
        estimatedFeesOnCollected = roundCents(estimatedFeesOnCollected + fee);
      }
      if (buyer.status === 'deposit_paid') {
        committedPipelineGross = roundCents(
          committedPipelineGross + Math.max(0, totalBuyerValue - paid)
        );
      }
    } else if (buyer.status === 'committed') {
      committedBuyersCount += 1;
      committedPipelineGross = roundCents(committedPipelineGross + totalBuyerValue);
    } else {
      leadBuyersCount += 1;
    }
  }

  const actualClearedBuyerFunds = roundCents(
    Math.max(0, grossCashCollected - estimatedFeesOnCollected)
  );
  const supplierUpfrontNeeded = math.supplierUpfrontOutlay;
  const remainingShortfallToOrder = roundCents(
    Math.max(0, supplierUpfrontNeeded - actualClearedBuyerFunds)
  );
  const fundedPercent =
    supplierUpfrontNeeded > 0
      ? roundCents((actualClearedBuyerFunds / supplierUpfrontNeeded) * 100)
      : 100;
  const canPlaceSupplierOrder =
    supplierUpfrontNeeded > 0 && actualClearedBuyerFunds >= supplierUpfrontNeeded;
  const surplusAfterSupplier = roundCents(
    Math.max(0, actualClearedBuyerFunds - supplierUpfrontNeeded)
  );

  const netPerUnit = Math.max(
    1,
    financials.unitSellPrice * (financials.buyerDepositPercent / 100) * (1 - feeRate)
  );
  const additionalUnitsNeeded =
    remainingShortfallToOrder > 0 ? Math.ceil(remainingShortfallToOrder / netPerUnit) : 0;
  const unitsPaidEquivalent =
    financials.unitSellPrice > 0
      ? roundCents(grossCashCollected / financials.unitSellPrice)
      : 0;

  return {
    totalBuyers: buyers.length,
    paidBuyersCount,
    committedBuyersCount,
    leadBuyersCount,
    unitsRequested,
    unitsPaidEquivalent,
    grossCashCollected,
    estimatedFeesOnCollected,
    actualClearedBuyerFunds,
    committedPipelineGross,
    supplierUpfrontNeeded,
    remainingShortfallToOrder,
    fundedPercent,
    canPlaceSupplierOrder,
    surplusAfterSupplier,
    additionalUnitsNeeded,
  };
}

export function getDefaultAgreement(deal: Deal): LegalAgreementConfig {
  const existing = deal.agreement;
  return {
    sellerLegalName: existing?.sellerLegalName ?? 'Your Legal Name / Business Name',
    sellerContact: existing?.sellerContact ?? 'your-email@example.com / (555) 000-0000',
    receivingAccount: existing?.receivingAccount ?? 'Varo Bank / Cash App',
    deliveryWindowDays:
      existing?.deliveryWindowDays ??
      Math.max(3, deal.financials.deliveryDay || deal.research.supplierLeadTimeDays + 3),
    refundCutoffDays: existing?.refundCutoffDays ?? 7,
    disclosedPreOrder: existing?.disclosedPreOrder ?? false,
    verifiedSupplierStock: existing?.verifiedSupplierStock ?? false,
    ringFencedAccount: existing?.ringFencedAccount ?? false,
  };
}

export function buildBuyerAgreementText(deal: Deal): string {
  const cfg = getDefaultAgreement(deal);
  const f = deal.financials;
  const depositPct = clamp(f.buyerDepositPercent, 0, 100);
  const balancePct = roundCents(100 - depositPct);
  const supplierLabel = deal.research.supplierName.trim() || 'verified wholesale supplier';

  return [
    `PRE-ORDER PURCHASE & 100% REFUND GUARANTEE`,
    `Product: ${deal.title}`,
    `Seller: ${cfg.sellerLegalName} (${cfg.sellerContact})`,
    ``,
    `1. TRANSPARENT PRE-ORDER DISCLOSURE`,
    `Buyer acknowledges that this item is NOT currently held in Seller's local warehouse stock. Seller is coordinating a direct batch purchase of ${f.quantity} units from ${supplierLabel} at ${formatCurrency(f.unitSellPrice)} per unit.`,
    ``,
    `2. PAYMENT & DEDICATED HOLDING TERMS`,
    `- Upfront Payment Due: ${depositPct}% of order total (${formatCurrency(roundCents(f.unitSellPrice * (depositPct / 100)))} per unit), paid to ${cfg.receivingAccount}.`,
    balancePct > 0
      ? `- Remaining Balance Due on Delivery: ${balancePct}% (${formatCurrency(roundCents(f.unitSellPrice * (balancePct / 100)))} per unit).`
      : `- Remaining Balance on Delivery: $0.00 (100% prepaid).`,
    `- Dedicated Funds Rule: Seller agrees to hold all buyer payments strictly in ${cfg.receivingAccount} solely to fund this batch purchase and will not commingle funds for personal use.`,
    ``,
    `3. FULFILLMENT TIMELINE`,
    `Once the ${f.quantity}-unit batch reaches 100% funding, Seller will place the supplier order within 1 business day. Estimated delivery / pickup is within ${cfg.deliveryWindowDays} calendar days of batch funding.`,
    ``,
    `4. AUTOMATIC 100% FULL-REFUND GUARANTEE`,
    `If the batch is not fully funded within ${cfg.refundCutoffDays} calendar days of payment, OR if the supplier raises prices, runs out of stock, or fails to ship on time, Buyer may cancel for an immediate, no-questions-asked 100% refund of every dollar paid, returned to Buyer's original payment method within 1 business day.`,
    ``,
    AS_IS_CLAUSE,
  ].join('\n');
}
