export type PaymentMethodId = 'direct_wire' | 'escrow' | 'card_stripe' | 'marketplace';

export type BuyerStatus = 'lead' | 'committed' | 'deposit_paid' | 'paid_full';

export type DealWorkflowStep = 1 | 2 | 3 | 4;

export interface PaymentMethodPreset {
  id: PaymentMethodId;
  label: string;
  feePercent: number;
  fixedFeePerTx: number;
  payoutHoldDays: number;
  note: string;
}

export interface DealFinancials {
  unitCost: number;
  quantity: number;
  supplierShipping: number;
  otherFixedCosts: number;
  unitSellPrice: number;
  buyerDepositPercent: number; // 0 to 100
  supplierDepositPercent: number; // 0 to 100 (what % supplier requires upfront)
  paymentMethod: PaymentMethodId;
  feePercent: number;
  fixedFeePerTx: number;
  payoutHoldDays: number;
  supplierPaymentDay: number;
  deliveryDay: number;
  targetBuyerCount: number;
}

export interface BuyerRecord {
  id: string;
  name: string;
  channel: string; // e.g., "Local Cafe Outreach", "Facebook Marketplace", "LinkedIn"
  contact: string;
  units: number;
  agreedUnitPrice: number;
  amountPaid: number; // Gross dollars actually collected from buyer so far
  status: BuyerStatus;
  notes: string;
  updatedAt: string;
}

export interface BuyerResearchNotes {
  targetAudience: string;
  outreachChannel: string;
  demandProof: string;
  maxWillingPrice: number;
  supplierName: string;
  supplierLeadTimeDays: number;
  supplierTermsNote: string;
}

export interface LegalAgreementConfig {
  sellerLegalName: string;
  sellerContact: string;
  receivingAccount: string;
  deliveryWindowDays: number;
  refundCutoffDays: number;
  disclosedPreOrder: boolean;
  verifiedSupplierStock: boolean;
  ringFencedAccount: boolean;
}

export interface Deal {
  id: string;
  title: string;
  category: string;
  activeStep: DealWorkflowStep;
  supplierOrderPlaced: boolean;
  createdAt: string;
  financials: DealFinancials;
  research: BuyerResearchNotes;
  buyers: BuyerRecord[];
  agreement?: LegalAgreementConfig;
}

export interface TimelineEvent {
  id: string;
  day: number;
  label: string;
  detail: string;
  type: 'start' | 'inflow' | 'outflow' | 'hold';
  amount: number;
  runningBalance: number;
  isShortfall: boolean;
}

export interface DealMathResult {
  totalProductCost: number;
  totalSupplierOutlay: number;
  supplierUpfrontOutlay: number;
  supplierDeliveryOutlay: number;
  grossRevenue: number;
  totalPaymentFees: number;
  netRevenueAfterFees: number;
  grossUpfrontFromBuyers: number;
  upfrontPaymentFees: number;
  clearedUpfrontCash: number;
  clearedDeliveryCash: number;
  upfrontShortfall: number;
  minCashDuringDeal: number;
  ownCashRequired: number;
  netProfit: number;
  profitPerUnit: number;
  profitMarginPct: number;
  buyerCoverageRatio: number; // clearedUpfrontCash / supplierUpfrontOutlay
  hasTimingGap: boolean;
  hasAmountShortfall: boolean;
  isZeroCapitalViable: boolean;
  minDepositPercentRequired: number | null; // null if impossible even at 100% deposit
  minSellPriceForZeroCapital: number;
  minUnitsPrepaidToFundSupplier: number;
  timeline: TimelineEvent[];
  warnings: string[];
}

export interface BuyerFundingProgress {
  totalBuyers: number;
  paidBuyersCount: number;
  committedBuyersCount: number;
  leadBuyersCount: number;
  unitsRequested: number;
  unitsPaidEquivalent: number;
  grossCashCollected: number;
  estimatedFeesOnCollected: number;
  actualClearedBuyerFunds: number;
  committedPipelineGross: number;
  supplierUpfrontNeeded: number;
  remainingShortfallToOrder: number;
  fundedPercent: number;
  canPlaceSupplierOrder: boolean;
  surplusAfterSupplier: number;
  additionalUnitsNeeded: number;
}
