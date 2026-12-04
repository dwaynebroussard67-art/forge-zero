import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Lock,
  Plus,
  Trash2,
  Unlock,
  Wrench,
} from 'lucide-react';
import {
  BuyerRecord,
  BuyerResearchNotes,
  BuyerStatus,
  Deal,
  DealFinancials,
  DealWorkflowStep,
  LegalAgreementConfig,
} from '../types/deal';
import {
  buildBuyerAgreementText,
  calculateBuyerFundingProgress,
  calculateDealMath,
  formatCurrency,
  formatPercent,
  getDefaultAgreement,
  solveForZeroCapital,
} from '../utils/dealMath';

interface WorkflowViewProps {
  deal: Deal;
  onSetStep: (step: DealWorkflowStep) => void;
  onUpdateResearch: (patch: Partial<BuyerResearchNotes>) => void;
  onUpdateFinancials: (patch: Partial<DealFinancials>) => void;
  onUpdateAgreement: (patch: Partial<LegalAgreementConfig>) => void;
  onAddBuyer: (buyer: Omit<BuyerRecord, 'id' | 'updatedAt'>) => void;
  onUpdateBuyer: (buyerId: string, patch: Partial<BuyerRecord>) => void;
  onDeleteBuyer: (buyerId: string) => void;
  onToggleOrderPlaced: (placed: boolean) => void;
  onOpenCalculator: () => void;
}

const STEPS: { num: DealWorkflowStep; label: string; shortDesc: string }[] = [
  { num: 1, label: '01. Find Buyers First', shortDesc: 'Confirm demand before sourcing' },
  { num: 2, label: '02. Find the Product', shortDesc: 'Match supplier cost & $0 math' },
  { num: 3, label: '03. Search & Lock Buyers', shortDesc: 'Collect buyer deposits upfront' },
  { num: 4, label: '04. Buy With Their Money', shortDesc: 'Pay supplier strictly from buyer cash' },
];

const STATUS_LABELS: Record<BuyerStatus, string> = {
  lead: 'Lead',
  committed: 'Committed',
  deposit_paid: 'Deposit Paid',
  paid_full: 'Paid in Full',
};

export const WorkflowView: React.FC<WorkflowViewProps> = ({
  deal,
  onSetStep,
  onUpdateResearch,
  onUpdateFinancials,
  onUpdateAgreement,
  onAddBuyer,
  onUpdateBuyer,
  onDeleteBuyer,
  onToggleOrderPlaced,
  onOpenCalculator,
}) => {
  const math = calculateDealMath(deal.financials);
  const funding = calculateBuyerFundingProgress(deal.buyers, deal.financials);
  const agreementCfg = getDefaultAgreement(deal);
  const agreementText = buildBuyerAgreementText(deal);
  const allComplianceChecked =
    agreementCfg.disclosedPreOrder &&
    agreementCfg.verifiedSupplierStock &&
    agreementCfg.ringFencedAccount;
  const [copiedAgreement, setCopiedAgreement] = useState(false);

  const handleCopyAgreement = async () => {
    try {
      await navigator.clipboard.writeText(agreementText);
      setCopiedAgreement(true);
      window.setTimeout(() => setCopiedAgreement(false), 2000);
    } catch {
      // Fallback if clipboard permission is restricted
      setCopiedAgreement(true);
      window.setTimeout(() => setCopiedAgreement(false), 2000);
    }
  };

  // Add Buyer Form State
  const [showAddBuyer, setShowAddBuyer] = useState(false);
  const [buyerName, setBuyerName] = useState('');
  const [buyerChannel, setBuyerChannel] = useState(deal.research.outreachChannel || 'Direct Outreach');
  const [buyerContact, setBuyerContact] = useState('');
  const [buyerUnits, setBuyerUnits] = useState('2');
  const [buyerPrice, setBuyerPrice] = useState(String(deal.financials.unitSellPrice));
  const [buyerStatus, setBuyerStatus] = useState<BuyerStatus>('paid_full');
  const [buyerPaid, setBuyerPaid] = useState(String(deal.financials.unitSellPrice * 2));
  const [buyerNotes, setBuyerNotes] = useState('');
  const [formError, setFormError] = useState('');

  const syncDefaultPaid = (unitsStr: string, priceStr: string, status: BuyerStatus) => {
    const u = Math.max(1, Number(unitsStr) || 1);
    const p = Math.max(0, Number(priceStr) || 0);
    if (status === 'paid_full') {
      setBuyerPaid(String(Math.round(u * p * 100) / 100));
    } else if (status === 'deposit_paid') {
      const dep = (deal.financials.buyerDepositPercent || 50) / 100;
      setBuyerPaid(String(Math.round(u * p * dep * 100) / 100));
    } else {
      setBuyerPaid('0');
    }
  };

  const handleAddBuyerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = buyerName.trim();
    const unitsNum = Number(buyerUnits);
    const priceNum = Number(buyerPrice);
    const paidNum = Number(buyerPaid);

    if (!trimmedName) {
      setFormError('Enter a buyer name or business before saving.');
      return;
    }
    if (!Number.isFinite(unitsNum) || unitsNum < 1) {
      setFormError('Units must be at least 1.');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setFormError('Agreed unit price must be greater than $0.');
      return;
    }
    if (!Number.isFinite(paidNum) || paidNum < 0) {
      setFormError('Amount paid cannot be negative.');
      return;
    }

    setFormError('');
    onAddBuyer({
      name: trimmedName,
      channel: buyerChannel.trim() || 'Direct Outreach',
      contact: buyerContact.trim() || 'Not listed',
      units: Math.round(unitsNum),
      agreedUnitPrice: priceNum,
      amountPaid: buyerStatus === 'lead' || buyerStatus === 'committed' ? 0 : paidNum,
      status: buyerStatus,
      notes: buyerNotes.trim(),
    });

    setBuyerName('');
    setBuyerContact('');
    setBuyerNotes('');
    setShowAddBuyer(false);
  };

  const handleStatusChange = (buyer: BuyerRecord, nextStatus: BuyerStatus) => {
    let nextPaid = buyer.amountPaid;
    const fullTotal = buyer.units * buyer.agreedUnitPrice;
    if (nextStatus === 'paid_full' && nextPaid < fullTotal) {
      nextPaid = fullTotal;
    } else if (nextStatus === 'deposit_paid' && nextPaid === 0) {
      const depPct = Math.max(50, deal.financials.buyerDepositPercent) / 100;
      nextPaid = Math.round(fullTotal * depPct * 100) / 100;
    } else if (nextStatus === 'lead' || nextStatus === 'committed') {
      nextPaid = 0;
    }
    onUpdateBuyer(buyer.id, { status: nextStatus, amountPaid: nextPaid });
  };

  const clampedFundingBar = Math.min(100, Math.max(0, funding.fundedPercent));

  return (
    <div className="space-y-6">
      {/* Header & 4-Step Pipeline Navigation */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500">
              {deal.category} <span aria-hidden="true">·</span> Starting Cash: $0.00
            </p>
            <h1 className="mt-0.5 text-xl font-bold text-slate-900 tracking-tight">
              {deal.title}
            </h1>
          </div>
          <div className="text-sm font-mono tabular-nums text-slate-700 shrink-0">
            Supplier Funding:{' '}
            <span
              data-testid="workflow-funded-pct"
              className={`font-semibold ${
                funding.canPlaceSupplierOrder ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {formatPercent(funding.fundedPercent, 0)}
            </span>
          </div>
        </div>

        <nav
          aria-label="Four-step zero-capital workflow"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
        >
          {STEPS.map((step) => {
            const isActive = deal.activeStep === step.num;
            const isStep4Locked = step.num === 4 && !funding.canPlaceSupplierOrder;
            return (
              <button
                key={step.num}
                type="button"
                onClick={() => onSetStep(step.num)}
                aria-current={isActive ? 'step' : undefined}
                className={`text-left px-5 py-4 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-700 ${
                  isActive
                    ? 'bg-blue-50/70 text-blue-900'
                    : 'bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-semibold whitespace-nowrap ${
                      isActive ? 'text-blue-800' : 'text-slate-900'
                    }`}
                  >
                    {step.label}
                  </span>
                  {step.num === 4 && (
                    isStep4Locked ? (
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    )
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500">{step.shortDesc}</p>
              </button>
            );
          })}
        </nav>
      </section>

      {/* STEP 1: Find Buyers First */}
      {deal.activeStep === 1 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                01. Find Buyers First
              </h2>
              <p className="text-sm text-slate-600">
                Lock down who is already buying and what price they will pay before you ever call a supplier.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0">
              Own cash spent: $0.00
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="wf-audience" className="block text-xs font-medium text-slate-700 mb-1.5">
                Who are the exact buyers?
              </label>
              <input
                id="wf-audience"
                type="text"
                value={deal.research.targetAudience}
                onChange={(e) => onUpdateResearch({ targetAudience: e.target.value })}
                placeholder="e.g., Local weekend food stall owners"
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label htmlFor="wf-channel" className="block text-xs font-medium text-slate-700 mb-1.5">
                Where can you reach them for $0?
              </label>
              <input
                id="wf-channel"
                type="text"
                value={deal.research.outreachChannel}
                onChange={(e) => onUpdateResearch({ outreachChannel: e.target.value })}
                placeholder="e.g., In-person walk-ins, Facebook groups, cold email"
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label htmlFor="wf-max-price" className="block text-xs font-medium text-slate-700 mb-1.5">
                Verified Buyer Willingness-to-Pay ($ / unit)
              </label>
              <input
                id="wf-max-price"
                type="number"
                min={0}
                value={deal.research.maxWillingPrice}
                onChange={(e) =>
                  onUpdateResearch({ maxWillingPrice: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="wf-proof" className="block text-xs font-medium text-slate-700 mb-1.5">
                Buyer Demand Proof (Conversations, Quotes, Pain Points)
              </label>
              <textarea
                id="wf-proof"
                rows={3}
                value={deal.research.demandProof}
                onChange={(e) => onUpdateResearch({ demandProof: e.target.value })}
                placeholder="Record exact buyer quotes confirming they want this product and will prepay."
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end">
            <button
              type="button"
              onClick={() => onSetStep(2)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Next: Find the Product
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 2: Find the Product */}
      {deal.activeStep === 2 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                02. Find the Product &amp; Verify $0-Capital Margin
              </h2>
              <p className="text-sm text-slate-600">
                Match a supplier whose total cost + freight stays well below buyer upfront payments.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCalculator}
              className="text-sm font-medium text-blue-700 hover:text-blue-900 underline underline-offset-2 whitespace-nowrap shrink-0"
            >
              Open Full Math Calculator
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2">
              <label htmlFor="wf-supplier" className="block text-xs font-medium text-slate-700 mb-1.5">
                Supplier / Liquidator Name
              </label>
              <input
                id="wf-supplier"
                type="text"
                value={deal.research.supplierName}
                onChange={(e) => onUpdateResearch({ supplierName: e.target.value })}
                placeholder="e.g., Pacific Wholesale Distributors"
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label htmlFor="wf-leadtime" className="block text-xs font-medium text-slate-700 mb-1.5">
                Supplier Lead Time (Days)
              </label>
              <input
                id="wf-leadtime"
                type="number"
                min={0}
                value={deal.research.supplierLeadTimeDays}
                onChange={(e) =>
                  onUpdateResearch({
                    supplierLeadTimeDays: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="wf-terms" className="block text-xs font-medium text-slate-700 mb-1.5">
                Supplier Payment &amp; Shipping Terms
              </label>
              <input
                id="wf-terms"
                type="text"
                value={deal.research.supplierTermsNote}
                onChange={(e) => onUpdateResearch({ supplierTermsNote: e.target.value })}
                placeholder="e.g., MOQ 10 units, accepts ACH/Zelle, ships in 5 days"
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          {/* Live Deal Math Check inside Step 2 */}
          <div className="border border-slate-200 rounded-lg p-5 bg-slate-50/70 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                {math.isZeroCapitalViable ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                    <span className="text-emerald-800">
                      Math Passes: $0.00 Own Money Needed · Net Profit {formatCurrency(math.netProfit)}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-red-700" aria-hidden="true" />
                    <span className="text-red-800">
                      Math Warning: Current terms need {formatCurrency(math.ownCashRequired)} out-of-pocket
                    </span>
                  </>
                )}
              </div>
              {!math.isZeroCapitalViable && (
                <button
                  type="button"
                  onClick={() => onUpdateFinancials(solveForZeroCapital(deal.financials))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap shrink-0"
                >
                  <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                  Auto-Fix for $0 Capital
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Supplier Total</p>
                <p className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatCurrency(math.totalSupplierOutlay)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Buyer Cash Upfront</p>
                <p className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatCurrency(math.clearedUpfrontCash)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Units Needed to Fund</p>
                <p className="font-mono font-semibold tabular-nums text-slate-900">
                  {math.minUnitsPrepaidToFundSupplier} / {deal.financials.quantity} units
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Profit Margin</p>
                <p className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatPercent(math.profitMarginPct)}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => onSetStep(1)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 border border-slate-300 rounded-lg whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to Step 1
            </button>
            <button
              type="button"
              onClick={() => onSetStep(3)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Next: Search &amp; Lock Buyers
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 3: Search & Lock Buyers */}
      {deal.activeStep === 3 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Funding Progress Header */}
          <div className="p-6 border-b border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  03. Search for Buyers &amp; Collect Funds First
                </h2>
                <p className="text-sm text-slate-600">
                  Collect cleared buyer cash until it reaches 100% of the supplier cost before placing the order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBuyerPrice(String(deal.financials.unitSellPrice));
                  syncDefaultPaid(buyerUnits, String(deal.financials.unitSellPrice), buyerStatus);
                  setShowAddBuyer((v) => !v);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                {showAddBuyer ? 'Cancel New Buyer' : 'Add Buyer'}
              </button>
            </div>

            {/* Live Supplier Funding Bar */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="font-medium text-slate-700">
                  Cleared Buyer Cash:{' '}
                  <span data-testid="cleared-buyer-cash" className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatCurrency(funding.actualClearedBuyerFunds)}
                  </span>{' '}
                  of{' '}
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatCurrency(funding.supplierUpfrontNeeded)}
                  </span>{' '}
                  supplier cost needed
                </span>
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    funding.canPlaceSupplierOrder ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {funding.canPlaceSupplierOrder
                    ? `100% Funded · +${formatCurrency(funding.surplusAfterSupplier)} profit buffer`
                    : `${formatCurrency(funding.remainingShortfallToOrder)} still needed (~${funding.additionalUnitsNeeded} more units)`}
                </span>
              </div>
              <div
                className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden"
                role="progressbar"
                aria-valuenow={Math.round(clampedFundingBar)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Supplier order funding progress from buyer cash"
              >
                <div
                  className={`h-full transition-all duration-200 ${
                    funding.canPlaceSupplierOrder ? 'bg-emerald-600' : 'bg-blue-700'
                  }`}
                  style={{ width: `${clampedFundingBar}%` }}
                />
              </div>
            </div>
          </div>

          {/* Inline Add Buyer Form */}
          {showAddBuyer && (
            <form
              onSubmit={handleAddBuyerSubmit}
              className="p-6 bg-slate-50 border-b border-slate-200 space-y-4"
              noValidate
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Log Buyer Lead or Payment</h3>
                <span className="text-xs text-slate-500">All amounts tracked in USD</span>
              </div>

              {formError && (
                <div role="alert" className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="add-buyer-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Buyer / Business Name *
                  </label>
                  <input
                    id="add-buyer-name"
                    type="text"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="e.g., Summit Coffee Cart"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="add-buyer-channel" className="block text-xs font-medium text-slate-700 mb-1">
                    Where You Found Them
                  </label>
                  <input
                    id="add-buyer-channel"
                    type="text"
                    value={buyerChannel}
                    onChange={(e) => setBuyerChannel(e.target.value)}
                    placeholder="e.g., Facebook Group, Walk-In"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="add-buyer-contact" className="block text-xs font-medium text-slate-700 mb-1">
                    Email or Phone
                  </label>
                  <input
                    id="add-buyer-contact"
                    type="text"
                    value={buyerContact}
                    onChange={(e) => setBuyerContact(e.target.value)}
                    placeholder="buyer@business.com"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="add-buyer-units" className="block text-xs font-medium text-slate-700 mb-1">
                    Units
                  </label>
                  <input
                    id="add-buyer-units"
                    type="number"
                    min={1}
                    value={buyerUnits}
                    onChange={(e) => {
                      setBuyerUnits(e.target.value);
                      syncDefaultPaid(e.target.value, buyerPrice, buyerStatus);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="add-buyer-price" className="block text-xs font-medium text-slate-700 mb-1">
                    Agreed Unit Price ($)
                  </label>
                  <input
                    id="add-buyer-price"
                    type="number"
                    min={1}
                    value={buyerPrice}
                    onChange={(e) => {
                      setBuyerPrice(e.target.value);
                      syncDefaultPaid(buyerUnits, e.target.value, buyerStatus);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="add-buyer-status" className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Status
                  </label>
                  <select
                    id="add-buyer-status"
                    value={buyerStatus}
                    onChange={(e) => {
                      const next = e.target.value as BuyerStatus;
                      setBuyerStatus(next);
                      syncDefaultPaid(buyerUnits, buyerPrice, next);
                    }}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="lead">Lead (Not Paid)</option>
                    <option value="committed">Committed (Invoice Sent)</option>
                    <option value="deposit_paid">Deposit Paid</option>
                    <option value="paid_full">Paid in Full</option>
                  </select>
                </div>

                {(buyerStatus === 'deposit_paid' || buyerStatus === 'paid_full') && (
                  <div>
                    <label htmlFor="add-buyer-paid" className="block text-xs font-medium text-slate-700 mb-1">
                      Gross Cash Collected ($)
                    </label>
                    <input
                      id="add-buyer-paid"
                      type="number"
                      min={0}
                      step="0.01"
                      value={buyerPaid}
                      onChange={(e) => setBuyerPaid(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label htmlFor="add-buyer-notes" className="block text-xs font-medium text-slate-700 mb-1">
                    Notes
                  </label>
                  <input
                    id="add-buyer-notes"
                    type="text"
                    value={buyerNotes}
                    onChange={(e) => setBuyerNotes(e.target.value)}
                    placeholder="Payment confirmation or delivery preference"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddBuyer(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 border border-slate-300 bg-white rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  Save Buyer
                </button>
              </div>
            </form>
          )}

          {/* Buyer List Table */}
          {deal.buyers.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">No buyers logged for this deal yet</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Add your first buyer lead or prepaid order so you can track how close you are to funding the supplier purchase with $0 of your own cash.
              </p>
              <button
                type="button"
                onClick={() => setShowAddBuyer(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add First Buyer
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 pl-6 pr-3">Buyer</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Units</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Order Value</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Paid So Far</th>
                    <th className="py-3 px-3 whitespace-nowrap">Status</th>
                    <th className="py-3 pl-3 pr-6 text-right whitespace-nowrap">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {deal.buyers.map((buyer) => (
                    <tr key={buyer.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 pl-6 pr-3">
                        <div className="font-medium text-slate-900">{buyer.name}</div>
                        <div className="text-xs text-slate-500">
                          {buyer.channel} <span aria-hidden="true">·</span> {buyer.contact}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {buyer.units}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(buyer.units * buyer.agreedUnitPrice)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(buyer.amountPaid)}
                      </td>
                      <td className="py-3.5 px-3">
                        <select
                          aria-label={`Payment status for ${buyer.name}`}
                          value={buyer.status}
                          onChange={(e) => handleStatusChange(buyer, e.target.value as BuyerStatus)}
                          className={`px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600 ${
                            buyer.status === 'paid_full'
                              ? 'text-emerald-800'
                              : buyer.status === 'deposit_paid'
                              ? 'text-blue-800'
                              : 'text-slate-700'
                          }`}
                        >
                          {Object.entries(STATUS_LABELS).map(([val, lbl]) => (
                            <option key={val} value={val}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteBuyer(buyer.id)}
                          aria-label={`Remove ${buyer.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Buyer Pre-Order Terms & 100% Refund Guarantee */}
          <div className="p-6 border-t border-slate-200 bg-slate-50/40 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <FileText className="w-4 h-4 text-blue-700 mt-1 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Buyer Pre-Order Terms &amp; 100% Refund Agreement
                  </h3>
                  <p className="text-xs text-slate-600">
                    Send these written terms before accepting money via Varo or Cash App so buyers know it is a pre-order with a strict refund deadline.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyAgreement}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {copiedAgreement ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    Copied Terms
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Buyer Agreement
                  </>
                )}
              </button>
            </div>

            {/* 3 Compliance Guardrail Checkboxes */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="flex items-start gap-2.5 p-3 bg-white border border-slate-200 rounded-lg cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={agreementCfg.disclosedPreOrder}
                  onChange={(e) => onUpdateAgreement({ disclosedPreOrder: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>
                  <strong className="block text-slate-900">Disclosed Pre-Order</strong>
                  Told buyers in writing items are ordered after batch funds.
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 bg-white border border-slate-200 rounded-lg cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={agreementCfg.verifiedSupplierStock}
                  onChange={(e) => onUpdateAgreement({ verifiedSupplierStock: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>
                  <strong className="block text-slate-900">Verified Real Supplier</strong>
                  Confirmed live stock, quote, and ship date by phone/email.
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 bg-white border border-slate-200 rounded-lg cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={agreementCfg.ringFencedAccount}
                  onChange={(e) => onUpdateAgreement({ ringFencedAccount: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>
                  <strong className="block text-slate-900">Funds Kept Separate</strong>
                  Holding buyer cash untouched in {agreementCfg.receivingAccount} until order/refund.
                </span>
              </label>
            </div>

            {/* Editable Terms Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label htmlFor="ag-seller-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Your Legal / Business Name
                </label>
                <input
                  id="ag-seller-name"
                  type="text"
                  value={agreementCfg.sellerLegalName}
                  onChange={(e) => onUpdateAgreement({ sellerLegalName: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="ag-seller-contact" className="block text-xs font-medium text-slate-700 mb-1">
                  Your Phone / Email
                </label>
                <input
                  id="ag-seller-contact"
                  type="text"
                  value={agreementCfg.sellerContact}
                  onChange={(e) => onUpdateAgreement({ sellerContact: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="ag-bank" className="block text-xs font-medium text-slate-700 mb-1">
                  Receiving Bank / App
                </label>
                <input
                  id="ag-bank"
                  type="text"
                  value={agreementCfg.receivingAccount}
                  onChange={(e) => onUpdateAgreement({ receivingAccount: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="ag-delivery-days" className="block text-xs font-medium text-slate-700 mb-1">
                  Delivery Window (Days)
                </label>
                <input
                  id="ag-delivery-days"
                  type="number"
                  min={1}
                  max={90}
                  value={agreementCfg.deliveryWindowDays}
                  onChange={(e) =>
                    onUpdateAgreement({
                      deliveryWindowDays: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="ag-refund-days" className="block text-xs font-medium text-slate-700 mb-1">
                  Full-Refund Cutoff (Days)
                </label>
                <input
                  id="ag-refund-days"
                  type="number"
                  min={1}
                  max={60}
                  value={agreementCfg.refundCutoffDays}
                  onChange={(e) =>
                    onUpdateAgreement({
                      refundCutoffDays: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {/* Live Agreement Preview */}
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <pre
                data-testid="buyer-agreement-preview"
                className="text-xs font-sans text-slate-700 whitespace-pre-wrap leading-relaxed"
              >
                {agreementText}
              </pre>
              <p className="mt-3 pt-3 border-t border-slate-200 text-[11px] text-slate-500">
                Plain-language template for transparent pre-order terms — verify state/local sales tax and seller rules in your jurisdiction before collecting funds.
              </p>
            </div>
          </div>

          {/* Footer Navigation */}
          <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-4 bg-slate-50/40">
            <button
              type="button"
              onClick={() => onSetStep(2)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 border border-slate-300 bg-white rounded-lg whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to Step 2
            </button>
            <button
              type="button"
              onClick={() => onSetStep(4)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Next: Buy With Their Money
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 4: Buy With Their Money */}
      {deal.activeStep === 4 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="border-b border-slate-200 pb-4">
            <h2 className="text-lg font-semibold text-slate-900">
              04. Buy the Product With Their Money
            </h2>
            <p className="text-sm text-slate-600">
              This safety gate ensures you only send the supplier payment once cleared buyer funds cover 100% of the purchase.
            </p>
          </div>

          {!funding.canPlaceSupplierOrder ? (
            <div
              data-testid="step4-locked-gate"
              className="border border-amber-200 bg-amber-50/70 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-amber-800 mt-0.5 shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-amber-950">
                    Supplier Order Locked — Collect {formatCurrency(funding.remainingShortfallToOrder)} More First
                  </h3>
                  <p className="text-sm text-amber-900">
                    You currently have{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatCurrency(funding.actualClearedBuyerFunds)}
                    </span>{' '}
                    in cleared buyer funds, but the supplier requires{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatCurrency(funding.supplierUpfrontNeeded)}
                    </span>
                    . Placing the order now would force you to spend your own money.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onSetStep(3)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  Return to Step 3 &amp; Collect Buyer Funds
                </button>
                <span className="text-xs font-mono text-amber-900 tabular-nums">
                  Need ~{funding.additionalUnitsNeeded} more prepaid units
                </span>
              </div>
            </div>
          ) : (
            <div
              data-testid="step4-unlocked-gate"
              className="border border-emerald-200 bg-emerald-50/60 rounded-xl p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="text-base font-semibold text-emerald-950">
                      Funded by Buyers — Ready to Order ($0.00 Own Money)
                    </h3>
                    <p className="text-sm text-emerald-900">
                      Cleared buyer payments exceed your supplier outlay by{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {formatCurrency(funding.surplusAfterSupplier)}
                      </span>
                      .
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleOrderPlaced(!deal.supplierOrderPlaced)}
                  className={`px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    deal.supplierOrderPlaced
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      : 'bg-blue-700 hover:bg-blue-800 text-white'
                  }`}
                >
                  {deal.supplierOrderPlaced
                    ? 'Supplier Order Placed (Undo)'
                    : 'Mark Supplier Order Placed'}
                </button>
              </div>

              {deal.supplierOrderPlaced && (
                <p className="text-sm font-medium text-emerald-900 pt-2 border-t border-emerald-200">
                  Order logged as placed with {deal.research.supplierName || 'supplier'} using 100% buyer funds.
                </p>
              )}
            </div>
          )}

          {!allComplianceChecked && (
            <div className="border border-slate-200 bg-slate-50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-xs text-slate-700">
                Complete all 3 buyer-protection checks in Step 3 (pre-order disclosure, verified supplier stock, separate holding account) before ordering.
              </p>
              <button
                type="button"
                onClick={() => onSetStep(3)}
                className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline whitespace-nowrap shrink-0"
              >
                Review Step 3 Terms
              </button>
            </div>
          )}

          {/* Exact Disbursement Breakdown */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Pass-Through Disbursement Breakdown
              </h3>
            </div>
            <dl className="divide-y divide-slate-200 text-sm px-5">
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-600">Gross Cash Collected From {funding.paidBuyersCount} Paid Buyers</dt>
                <dd className="font-mono font-medium tabular-nums text-slate-900">
                  {formatCurrency(funding.grossCashCollected)}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-600">Less Payment Processing Fees ({deal.financials.feePercent}%)</dt>
                <dd className="font-mono font-medium tabular-nums text-slate-700">
                  -{formatCurrency(funding.estimatedFeesOnCollected)}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="font-medium text-slate-900">Cleared Buyer Cash Available</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatCurrency(funding.actualClearedBuyerFunds)}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-600">
                  Less Supplier Payment ({deal.research.supplierName || 'Supplier'})
                </dt>
                <dd className="font-mono font-medium tabular-nums text-slate-900">
                  -{formatCurrency(funding.supplierUpfrontNeeded)}
                </dd>
              </div>
              <div className="py-3.5 flex items-center justify-between gap-4">
                <dt className="font-semibold text-slate-900">
                  {funding.canPlaceSupplierOrder
                    ? 'Net Surplus Kept After Paying Supplier'
                    : 'Remaining Shortfall Before You Can Order'}
                </dt>
                <dd
                  className={`font-mono text-base font-bold tabular-nums ${
                    funding.canPlaceSupplierOrder ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {funding.canPlaceSupplierOrder
                    ? formatCurrency(funding.surplusAfterSupplier)
                    : `-${formatCurrency(funding.remainingShortfallToOrder)}`}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      )}
    </div>
  );
};
