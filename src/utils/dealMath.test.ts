import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBuyerAgreementText,
  calculateBuyerFundingProgress,
  calculateDealMath,
  getDefaultAgreement,
  solveForZeroCapital,
} from './dealMath';
import { BuyerRecord, Deal, DealFinancials } from '../types/deal';

const baseViableDeal: DealFinancials = {
  unitCost: 120,
  quantity: 10,
  supplierShipping: 100,
  otherFixedCosts: 0,
  unitSellPrice: 195,
  buyerDepositPercent: 100,
  supplierDepositPercent: 100,
  paymentMethod: 'direct_wire',
  feePercent: 0,
  fixedFeePerTx: 0,
  payoutHoldDays: 0,
  supplierPaymentDay: 1,
  deliveryDay: 7,
  targetBuyerCount: 5,
};

test('100% upfront wire deal requires $0 own cash and is viable', () => {
  const result = calculateDealMath(baseViableDeal);
  assert.equal(result.totalSupplierOutlay, 1300);
  assert.equal(result.clearedUpfrontCash, 1950);
  assert.equal(result.upfrontShortfall, 0);
  assert.equal(result.minCashDuringDeal, 0);
  assert.equal(result.ownCashRequired, 0);
  assert.equal(result.netProfit, 650);
  assert.equal(result.isZeroCapitalViable, true);
  assert.equal(result.warnings.length, 0);
});

test('low buyer deposit creates a cash shortfall and fails $0-capital check', () => {
  const lowDeposit: DealFinancials = {
    ...baseViableDeal,
    buyerDepositPercent: 40, // 40% of $1950 = $780 < $1300 supplier cost
  };
  const result = calculateDealMath(lowDeposit);
  assert.equal(result.clearedUpfrontCash, 780);
  assert.equal(result.upfrontShortfall, 520);
  assert.equal(result.ownCashRequired, 520);
  assert.equal(result.minCashDuringDeal, -520);
  assert.equal(result.hasAmountShortfall, true);
  assert.equal(result.isZeroCapitalViable, false);
  assert.ok(result.minDepositPercentRequired !== null && result.minDepositPercentRequired > 66);
});

test('processor payout hold longer than supplier due day creates timing shortfall', () => {
  const timingTrap: DealFinancials = {
    ...baseViableDeal,
    paymentMethod: 'marketplace',
    feePercent: 3.49,
    fixedFeePerTx: 0.49,
    payoutHoldDays: 7,
    supplierPaymentDay: 2, // Supplier wants cash on Day 2 before Day 7 payout clears!
  };
  const result = calculateDealMath(timingTrap);
  assert.equal(result.hasTimingGap, true);
  assert.equal(result.minCashDuringDeal, -1300);
  assert.equal(result.ownCashRequired, 1300);
  assert.equal(result.isZeroCapitalViable, false);
});

test('solveForZeroCapital fixes both timing gaps and deposit shortfalls automatically', () => {
  const brokenDeal: DealFinancials = {
    ...baseViableDeal,
    buyerDepositPercent: 30,
    feePercent: 2.9,
    fixedFeePerTx: 0.3,
    payoutHoldDays: 3,
    supplierPaymentDay: 1,
  };
  const before = calculateDealMath(brokenDeal);
  assert.equal(before.isZeroCapitalViable, false);

  const fixed = solveForZeroCapital(brokenDeal);
  const after = calculateDealMath(fixed);
  assert.equal(after.isZeroCapitalViable, true);
  assert.equal(after.ownCashRequired, 0);
  assert.equal(after.upfrontShortfall, 0);
  assert.equal(after.hasTimingGap, false);
  assert.ok(after.netProfit > 0);
});

test('solveForZeroCapital raises unit price when even 100% deposit loses money', () => {
  const underpricedDeal: DealFinancials = {
    ...baseViableDeal,
    unitSellPrice: 110, // Below $120 unit cost!
    buyerDepositPercent: 100,
  };
  const fixed = solveForZeroCapital(underpricedDeal);
  const after = calculateDealMath(fixed);
  assert.equal(after.isZeroCapitalViable, true);
  assert.equal(after.ownCashRequired, 0);
  assert.ok(fixed.unitSellPrice > 130);
});

test('buyer funding gate locks supplier order until cleared buyer cash covers supplier outlay', () => {
  const buyers: BuyerRecord[] = [
    {
      id: 'b1',
      name: 'Cafe North',
      channel: 'Cold Walk-In',
      contact: 'owner@cafenorth.example',
      units: 4,
      agreedUnitPrice: 195,
      amountPaid: 780,
      status: 'paid_full',
      notes: 'Wired upfront',
      updatedAt: '2026-12-01',
    },
    {
      id: 'b2',
      name: 'Roast House',
      channel: 'Referral',
      contact: 'ops@roasthouse.example',
      units: 3,
      agreedUnitPrice: 195,
      amountPaid: 0,
      status: 'committed',
      notes: 'Verbal yes, invoice sent',
      updatedAt: '2026-12-02',
    },
  ];

  // Only $780 paid vs $1,300 supplier cost -> locked!
  const partial = calculateBuyerFundingProgress(buyers, baseViableDeal);
  assert.equal(partial.actualClearedBuyerFunds, 780);
  assert.equal(partial.remainingShortfallToOrder, 520);
  assert.equal(partial.canPlaceSupplierOrder, false);
  assert.equal(partial.additionalUnitsNeeded, 3);

  // Now b2 pays $585 -> total $1,365 >= $1,300 -> unlocked!
  const updatedBuyers: BuyerRecord[] = [
    buyers[0],
    { ...buyers[1], amountPaid: 585, status: 'paid_full' },
  ];
  const funded = calculateBuyerFundingProgress(updatedBuyers, baseViableDeal);
  assert.equal(funded.actualClearedBuyerFunds, 1365);
  assert.equal(funded.remainingShortfallToOrder, 0);
  assert.equal(funded.canPlaceSupplierOrder, true);
  assert.equal(funded.surplusAfterSupplier, 65);
});

test('buildBuyerAgreementText includes pre-order disclosure, dedicated account, and 100% refund terms', () => {
  const sampleDeal: Deal = {
    id: 'deal-test',
    title: 'Stainless Prep Tables',
    category: 'Food Trucks',
    activeStep: 3,
    supplierOrderPlaced: false,
    createdAt: '2026-12-03',
    financials: baseViableDeal,
    research: {
      targetAudience: 'Food trucks',
      outreachChannel: 'Walk-ins',
      demandProof: '5 verbal commits',
      maxWillingPrice: 200,
      supplierName: 'Midwest Steel Supply',
      supplierLeadTimeDays: 5,
      supplierTermsNote: 'ACH upfront',
    },
    buyers: [],
    agreement: {
      sellerLegalName: 'Jordan Lee LLC',
      sellerContact: 'jordan@example.com',
      receivingAccount: 'Varo Bank / Cash App',
      deliveryWindowDays: 10,
      refundCutoffDays: 7,
      disclosedPreOrder: true,
      verifiedSupplierStock: true,
      ringFencedAccount: true,
    },
  };

  const defaults = getDefaultAgreement({ ...sampleDeal, agreement: undefined });
  assert.equal(defaults.receivingAccount, 'Varo Bank / Cash App');

  const text = buildBuyerAgreementText(sampleDeal);
  assert.match(text, /NOT currently held in Seller's local warehouse stock/);
  assert.match(text, /Jordan Lee LLC/);
  assert.match(text, /Varo Bank \/ Cash App/);
  assert.match(text, /100% refund/i);
  assert.match(text, /7 calendar days/);
});

