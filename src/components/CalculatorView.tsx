import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { Deal, DealFinancials, PaymentMethodId } from '../types/deal';
import {
  calculateDealMath,
  formatCurrency,
  formatPercent,
  PAYMENT_METHOD_PRESETS,
  solveForZeroCapital,
} from '../utils/dealMath';

interface CalculatorViewProps {
  deal: Deal;
  onUpdateFinancials: (patch: Partial<DealFinancials>) => void;
  onGoToWorkflow: () => void;
}

export const CalculatorView: React.FC<CalculatorViewProps> = ({
  deal,
  onUpdateFinancials,
  onGoToWorkflow,
}) => {
  const f = deal.financials;
  const math = calculateDealMath(f);

  const handleNumberChange = (field: keyof DealFinancials, raw: string) => {
    const parsed = raw === '' ? 0 : Number(raw);
    if (!Number.isNaN(parsed)) {
      onUpdateFinancials({ [field]: Math.max(0, parsed) });
    }
  };

  const handlePaymentPresetChange = (methodId: PaymentMethodId) => {
    const preset = PAYMENT_METHOD_PRESETS[methodId];
    onUpdateFinancials({
      paymentMethod: methodId,
      feePercent: preset.feePercent,
      fixedFeePerTx: preset.fixedFeePerTx,
      payoutHoldDays: preset.payoutHoldDays,
    });
  };

  const handleAutoFix = () => {
    const fixed = solveForZeroCapital(f);
    onUpdateFinancials(fixed);
  };

  // Compute SVG cash-flow bar chart bounds
  const balances = math.timeline.map((e) => e.runningBalance);
  const maxVal = Math.max(100, ...balances);
  const minVal = Math.min(0, ...balances);
  const range = Math.max(1, maxVal - minVal);
  const zeroYPercent = ((maxVal - 0) / range) * 100;

  return (
    <div className="space-y-6">
      {/* Verdict Header & KPI Strip */}
      <section
        aria-label="Zero-capital viability summary"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
              {math.isZeroCapitalViable ? (
                <>
                  <span className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold whitespace-nowrap shrink-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    $0 Capital Viable
                  </span>
                  <span className="hidden sm:inline text-slate-400" aria-hidden="true">·</span>
                  <span className="text-slate-600 text-xs sm:text-sm">
                    Buyer funds cover 100% of supplier purchase before money leaves your account
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 text-red-800 font-semibold whitespace-nowrap shrink-0">
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
                    Cash Shortfall Detected
                  </span>
                  <span className="hidden sm:inline text-slate-400" aria-hidden="true">·</span>
                  <span className="text-slate-600 text-xs sm:text-sm">
                    Current terms would require{' '}
                    <span className="font-mono tabular-nums font-semibold text-red-700">
                      {formatCurrency(math.ownCashRequired)}
                    </span>{' '}
                    of your own cash
                  </span>
                </>
              )}
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight text-balance">
              {deal.title}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!math.isZeroCapitalViable && (
              <button
                type="button"
                onClick={handleAutoFix}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <Wrench className="w-4 h-4" aria-hidden="true" />
                Auto-Fix for $0 Capital
              </button>
            )}
            <button
              type="button"
              onClick={onGoToWorkflow}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                math.isZeroCapitalViable
                  ? 'bg-blue-700 hover:bg-blue-800 text-white'
                  : 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-300'
              }`}
            >
              Open 4-Step Workflow
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 4-Column Tabular KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Your Own Cash Required</p>
            <p
              data-testid="kpi-own-cash"
              className={`mt-1.5 text-2xl font-mono font-semibold tabular-nums ${
                math.ownCashRequired > 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {formatCurrency(math.ownCashRequired)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Min balance: <span className="font-mono tabular-nums">{formatCurrency(math.minCashDuringDeal)}</span>
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Buyer Cash Before Purchase</p>
            <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {formatCurrency(math.clearedUpfrontCash)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Coverage:{' '}
              <span
                className={`font-mono tabular-nums font-medium ${
                  math.buyerCoverageRatio >= 1 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {math.buyerCoverageRatio.toFixed(2)}x
              </span>{' '}
              of supplier outlay
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Total Supplier Cost</p>
            <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {formatCurrency(math.totalSupplierOutlay)}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              {f.quantity} units × {formatCurrency(f.unitCost)} + {formatCurrency(f.supplierShipping)} freight
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Net Profit You Keep</p>
            <p
              data-testid="kpi-net-profit"
              className={`mt-1.5 text-2xl font-mono font-semibold tabular-nums ${
                math.netProfit > 0 ? 'text-slate-900' : 'text-red-700'
              }`}
            >
              {formatCurrency(math.netProfit)}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              {formatPercent(math.profitMarginPct)} margin · {formatCurrency(math.profitPerUnit)}/unit
            </p>
          </div>
        </div>
      </section>

      {/* Main 2-Column Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Input Controls */}
        <section
          aria-label="Deal math parameters"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              1. Product &amp; Pricing Math
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Set supplier quote and buyer price to verify pass-through profit.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="calc-unit-cost" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Supplier Unit Cost ($)
                </label>
                <input
                  id="calc-unit-cost"
                  type="number"
                  min={0}
                  step="1"
                  value={f.unitCost}
                  onChange={(e) => handleNumberChange('unitCost', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label htmlFor="calc-unit-sell" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Buyer Sell Price ($)
                </label>
                <input
                  id="calc-unit-sell"
                  type="number"
                  min={0}
                  step="1"
                  value={f.unitSellPrice}
                  onChange={(e) => handleNumberChange('unitSellPrice', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label htmlFor="calc-quantity" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Batch Quantity (Units)
                </label>
                <input
                  id="calc-quantity"
                  type="number"
                  min={1}
                  step="1"
                  value={f.quantity}
                  onChange={(e) => handleNumberChange('quantity', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label htmlFor="calc-shipping" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Supplier Shipping ($)
                </label>
                <input
                  id="calc-shipping"
                  type="number"
                  min={0}
                  step="5"
                  value={f.supplierShipping}
                  onChange={(e) => handleNumberChange('supplierShipping', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>
          </div>

          <hr className="border-slate-200" />

          <div>
            <h2 className="text-base font-semibold text-slate-900">
              2. Buyer Prepayment &amp; Fees
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Buyer upfront deposit must clear before you pay the supplier.
            </p>

            <div className="mt-4 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="calc-buyer-deposit" className="text-xs font-medium text-slate-700">
                    Buyer Upfront Payment (%)
                  </label>
                  <span className="text-xs font-mono font-semibold tabular-nums text-slate-900">
                    {f.buyerDepositPercent}% ({formatCurrency(math.grossUpfrontFromBuyers)})
                  </span>
                </div>
                <input
                  id="calc-buyer-deposit"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={f.buyerDepositPercent}
                  onChange={(e) => handleNumberChange('buyerDepositPercent', e.target.value)}
                  className="w-full h-2 bg-slate-200 rounded-lg cursor-pointer"
                />
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                  <span>0% (Risky)</span>
                  <span>
                    {math.minDepositPercentRequired !== null
                      ? `Min for $0 cash: ${math.minDepositPercentRequired}%`
                      : 'Raise sell price'}
                  </span>
                  <span>100% Prepaid</span>
                </div>
              </div>

              <div>
                <label htmlFor="calc-payment-method" className="block text-xs font-medium text-slate-700 mb-1.5">
                  How Buyers Pay You
                </label>
                <select
                  id="calc-payment-method"
                  value={f.paymentMethod}
                  onChange={(e) => handlePaymentPresetChange(e.target.value as PaymentMethodId)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                >
                  {Object.values(PAYMENT_METHOD_PRESETS).map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  {PAYMENT_METHOD_PRESETS[f.paymentMethod].note}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="calc-fee-pct" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Processor Fee (%)
                  </label>
                  <input
                    id="calc-fee-pct"
                    type="number"
                    min={0}
                    max={25}
                    step="0.1"
                    value={f.feePercent}
                    onChange={(e) => handleNumberChange('feePercent', e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label htmlFor="calc-supplier-deposit" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Supplier Upfront (%)
                  </label>
                  <input
                    id="calc-supplier-deposit"
                    type="number"
                    min={0}
                    max={100}
                    step="10"
                    value={f.supplierDepositPercent}
                    onChange={(e) => handleNumberChange('supplierDepositPercent', e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>
            </div>
          </div>

          <hr className="border-slate-200" />

          <div>
            <h2 className="text-base font-semibold text-slate-900">
              3. Settlement Timing (Days)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Never pay the supplier before buyer payouts clear into your bank.
            </p>

            <div className="mt-4 grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="calc-hold-days" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Payout Hold
                </label>
                <input
                  id="calc-hold-days"
                  type="number"
                  min={0}
                  max={30}
                  value={f.payoutHoldDays}
                  onChange={(e) => handleNumberChange('payoutHoldDays', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <label htmlFor="calc-supplier-day" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Pay Supplier
                </label>
                <input
                  id="calc-supplier-day"
                  type="number"
                  min={0}
                  max={30}
                  value={f.supplierPaymentDay}
                  onChange={(e) => handleNumberChange('supplierPaymentDay', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <label htmlFor="calc-delivery-day" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Delivery Day
                </label>
                <input
                  id="calc-delivery-day"
                  type="number"
                  min={1}
                  max={60}
                  value={f.deliveryDay}
                  onChange={(e) => handleNumberChange('deliveryDay', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Right: Cash-Flow Timeline & Exact $0-Capital Thresholds */}
        <div className="lg:col-span-7 space-y-6">
          {/* Actionable Warnings */}
          {math.warnings.length > 0 && (
            <section
              aria-label="Cash-flow alerts"
              className="bg-red-50/70 border border-red-200 rounded-xl p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-red-900">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
                  Why this breaks the $0-capital rule
                </div>
                <button
                  type="button"
                  onClick={handleAutoFix}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  Apply Automatic Fix
                </button>
              </div>
              <ul className="space-y-1.5 text-sm text-red-900/90 list-disc pl-5">
                {math.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Day-by-Day Cash Balance Chart + Ledger */}
          <section
            aria-label="Zero-capital cash flow timeline"
            className="bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Cash Balance Timeline (Starting at $0.00)
                </h2>
                <p className="text-xs text-slate-500">
                  Every bar must stay at or above the $0.00 floor line.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                Floor: $0.00
              </span>
            </div>

            {/* Clean Visual Balance Bar Chart */}
            <div className="px-6 pt-6 pb-4 border-b border-slate-200">
              <div className="relative h-44 w-full">
                {/* $0.00 Floor Line */}
                <div
                  className="absolute left-0 right-0 border-t border-dashed border-slate-400 pointer-events-none z-10"
                  style={{ top: `${zeroYPercent}%` }}
                />

                <div
                  className="relative h-full grid gap-3 items-stretch"
                  style={{ gridTemplateColumns: `repeat(${math.timeline.length}, minmax(0, 1fr))` }}
                >
                  {math.timeline.map((step) => {
                    const val = step.runningBalance;
                    const barHeightPct = Math.max(
                      val === 0 ? 1.5 : 4,
                      (Math.abs(val) / range) * 100
                    );
                    const topPct =
                      val >= 0
                        ? Math.max(0, zeroYPercent - barHeightPct)
                        : zeroYPercent;

                    return (
                      <div key={step.id} className="relative h-full flex flex-col justify-end">
                        <div
                          className={`absolute left-2 right-2 rounded-sm transition-all ${
                            step.isShortfall
                              ? 'bg-red-600'
                              : val > 0
                              ? 'bg-blue-700'
                              : 'bg-slate-400'
                          }`}
                          style={{
                            top: `${topPct}%`,
                            height: `${Math.min(barHeightPct, 100 - topPct)}%`,
                          }}
                          title={`Day ${step.day}: ${step.label} — Balance ${formatCurrency(val)}`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div
                className="mt-2.5 grid gap-2 text-center"
                style={{ gridTemplateColumns: `repeat(${math.timeline.length}, minmax(0, 1fr))` }}
              >
                {math.timeline.map((step) => {
                  const shortTag =
                    step.id === 'start'
                      ? 'Start'
                      : step.id === 'buyer-collect-hold'
                      ? 'Held'
                      : step.id === 'buyer-upfront-clear'
                      ? 'Cleared'
                      : step.id === 'supplier-upfront-pay'
                      ? 'Supplier'
                      : step.id === 'buyer-delivery-clear'
                      ? 'Balance'
                      : 'Settle';
                  return (
                    <div key={step.id} className="min-w-0">
                      <p className="text-[11px] font-mono text-slate-500 truncate">
                        D{step.day} · {shortTag}
                      </p>
                      <p
                        className={`text-xs font-mono font-semibold tabular-nums truncate ${
                          step.isShortfall ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {formatCurrency(step.runningBalance)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Chronological Ledger Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pl-6 pr-3 whitespace-nowrap">Day</th>
                    <th className="py-2.5 px-3">Cash Event</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Change</th>
                    <th className="py-2.5 pl-3 pr-6 text-right whitespace-nowrap">Account Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {math.timeline.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pl-6 pr-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        Day {ev.day}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900">{ev.label}</div>
                        <div className="text-xs text-slate-500">{ev.detail}</div>
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono text-xs font-medium whitespace-nowrap tabular-nums ${
                          ev.amount > 0
                            ? 'text-emerald-700'
                            : ev.amount < 0
                            ? 'text-slate-900'
                            : 'text-slate-400'
                        }`}
                      >
                        {ev.amount > 0
                          ? `+${formatCurrency(ev.amount)}`
                          : ev.amount < 0
                          ? formatCurrency(ev.amount)
                          : '$0.00'}
                      </td>
                      <td
                        className={`py-3 pl-3 pr-6 text-right font-mono text-sm font-semibold whitespace-nowrap tabular-nums ${
                          ev.isShortfall ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {formatCurrency(ev.runningBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Zero-Capital Guardrails & Exact Thresholds */}
          <section
            aria-label="Zero-capital threshold solver"
            className="bg-white border border-slate-200 rounded-xl p-6"
          >
            <div className="flex items-center gap-2 mb-4">
              <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                Exact $0-Capital Guardrails
              </h2>
            </div>

            <dl className="divide-y divide-slate-200 text-sm">
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-600">Prepaid units needed to buy entire batch</dt>
                <dd
                  className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                    math.minUnitsPrepaidToFundSupplier > f.quantity
                      ? 'text-red-700'
                      : 'text-slate-900'
                  }`}
                >
                  {math.minUnitsPrepaidToFundSupplier > f.quantity
                    ? `Exceeds ${f.quantity}-unit batch (raise deposit %)`
                    : `${math.minUnitsPrepaidToFundSupplier} of ${f.quantity} units`}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-600">Minimum buyer deposit required for $0 out-of-pocket</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                  {math.minDepositPercentRequired !== null
                    ? `${math.minDepositPercentRequired}%`
                    : 'Not viable at current price'}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-600">Minimum sell price at current deposit ({f.buyerDepositPercent}%)</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                  {formatCurrency(math.minSellPriceForZeroCapital)} / unit
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-600">Payment processor fees (paid from buyer revenue)</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                  {formatCurrency(math.totalPaymentFees)}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-600">Software / AI token cost per deal loop</dt>
                <dd className="font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                  $0.00 (0 tokens · runs locally)
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
};
