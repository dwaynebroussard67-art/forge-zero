import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  MARKETPLACE_FEE_PRESETS,
  calculateMetrics,
  formatCurrency,
  formatPercent,
  getFeePresetForMarket,
  type ArbitrageOpportunity,
  type DealAuditResult,
} from '../lib/arbitrage';

interface DealInspectorDrawerProps {
  opportunity: ArbitrageOpportunity | null;
  isSaved: boolean;
  onClose: () => void;
  onToggleWatchlist: (opp: ArbitrageOpportunity) => void;
  onSaveEdits: (updated: ArbitrageOpportunity) => void;
}

export function DealInspectorDrawer({
  opportunity,
  isSaved,
  onClose,
  onToggleWatchlist,
  onSaveEdits,
}: DealInspectorDrawerProps) {
  const [sourcePrice, setSourcePrice] = useState(0);
  const [targetPrice, setTargetPrice] = useState(0);
  const [targetMarket, setTargetMarket] = useState('eBay');
  const [marketplaceFeePct, setMarketplaceFeePct] = useState(13.25);
  const [paymentFeePct, setPaymentFeePct] = useState(0);
  const [fixedFee, setFixedFee] = useState(0.3);
  const [shippingCost, setShippingCost] = useState(11.5);
  const [prepAndTaxCost, setPrepAndTaxCost] = useState(0);

  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<DealAuditResult | null>(null);
  const [copiedTitle, setCopiedTitle] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    if (!opportunity) return;
    setSourcePrice(opportunity.sourcePrice);
    setTargetPrice(opportunity.targetPrice);
    setTargetMarket(opportunity.targetMarket);
    setMarketplaceFeePct(opportunity.marketplaceFeePct);
    setPaymentFeePct(opportunity.paymentFeePct);
    setFixedFee(opportunity.fixedFee);
    setShippingCost(opportunity.shippingCost);
    setPrepAndTaxCost(opportunity.prepAndTaxCost);
    setAuditResult(null);
    setAuditError(null);
    setSavedFeedback(false);
  }, [opportunity]);

  useEffect(() => {
    if (!opportunity) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [opportunity, onClose]);

  if (!opportunity) return null;

  const liveMetrics = calculateMetrics({
    sourcePrice,
    targetPrice,
    marketplaceFeePct,
    paymentFeePct,
    fixedFee,
    shippingCost,
    prepAndTaxCost,
  });

  const handleMarketPresetChange = (marketLabel: string) => {
    setTargetMarket(marketLabel);
    const preset = getFeePresetForMarket(marketLabel);
    setMarketplaceFeePct(preset.marketplaceFeePct);
    setPaymentFeePct(preset.paymentFeePct);
    setFixedFee(preset.fixedFee);
    setShippingCost(preset.defaultShippingCost);
  };

  const buildUpdatedOpp = (): ArbitrageOpportunity => ({
    ...opportunity,
    sourcePrice,
    targetPrice,
    targetMarket,
    marketplaceFeePct,
    paymentFeePct,
    fixedFee,
    shippingCost,
    prepAndTaxCost,
  });

  const handleApplyChanges = () => {
    onSaveEdits(buildUpdatedOpp());
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 1800);
  };

  const handleRunAudit = async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: opportunity.title,
          sku: opportunity.sku,
          category: opportunity.category,
          sourceMarket: opportunity.sourceMarket,
          sourcePrice,
          targetMarket,
          targetPrice,
        }),
      });
      const data = (await response.json()) as { audit?: DealAuditResult; error?: string };
      if (!response.ok || !data.audit) {
        throw new Error(data.error || 'Could not complete Gemini deal audit.');
      }
      setAuditResult(data.audit);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Failed to run deal audit.');
    } finally {
      setAuditLoading(false);
    }
  };

  const handleCopyListingTitle = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTitle(true);
      setTimeout(() => setCopiedTitle(false), 1800);
    } catch {
      // ignore clipboard denial in restricted frames
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspector-drawer-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/35"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white border-l border-slate-200 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500">
              <span>{opportunity.category}</span>
              {opportunity.sku && (
                <>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span className="font-mono">{opportunity.sku}</span>
                </>
              )}
              <span className="mx-1.5 text-slate-300">·</span>
              <span>{opportunity.demandVelocity} velocity</span>
            </div>
            <h2
              id="inspector-drawer-title"
              className="mt-1 text-base font-semibold text-slate-900 leading-snug"
            >
              {opportunity.title}
            </h2>
            <div className="mt-1 text-xs text-slate-600">
              {opportunity.sourceMarket} → <span className="font-medium text-slate-900">{targetMarket}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close deal inspector"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Key Live Metrics Strip */}
          <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-md border border-slate-200 bg-slate-50">
            <div className="p-3">
              <div className="text-[11px] font-medium text-slate-500">Net Profit</div>
              <div
                className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                  liveMetrics.netProfit > 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {liveMetrics.netProfit >= 0 ? '+' : ''}
                {formatCurrency(liveMetrics.netProfit)}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] font-medium text-slate-500">Return on Capital</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatPercent(liveMetrics.roiPct)}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] font-medium text-slate-500">Break-Even Buy</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatCurrency(liveMetrics.breakEvenBuyPrice)}
              </div>
            </div>
          </div>

          {/* Notes */}
          {opportunity.notes && (
            <div className="text-xs leading-relaxed text-slate-600 border-l-2 border-slate-300 pl-3">
              {opportunity.notes}
            </div>
          )}

          {/* Interactive Profit & Fee Simulator */}
          <section aria-label="Interactive fee and margin simulator" className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Live Margin &amp; Fee Simulator
              </h3>
              <button
                type="button"
                onClick={handleApplyChanges}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                {savedFeedback ? 'Saved to table' : 'Apply edits to deal'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sim-buy-price" className="block text-xs font-medium text-slate-700">
                  Buy Price ($)
                </label>
                <input
                  id="sim-buy-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={sourcePrice}
                  onChange={(e) => setSourcePrice(Number(e.target.value) || 0)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 font-mono text-sm tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="sim-sell-price" className="block text-xs font-medium text-slate-700">
                  Target Resale ($)
                </label>
                <input
                  id="sim-sell-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(Number(e.target.value) || 0)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 font-mono text-sm tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="sim-market" className="block text-xs font-medium text-slate-700">
                  Resale Marketplace
                </label>
                <select
                  id="sim-market"
                  value={targetMarket}
                  onChange={(e) => handleMarketPresetChange(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
                >
                  {MARKETPLACE_FEE_PRESETS.map((p) => (
                    <option key={p.id} value={p.label}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sim-fee-pct" className="block text-xs font-medium text-slate-700">
                  Platform Fee (%)
                </label>
                <input
                  id="sim-fee-pct"
                  type="number"
                  min="0"
                  max="50"
                  step="0.25"
                  value={marketplaceFeePct}
                  onChange={(e) => setMarketplaceFeePct(Number(e.target.value) || 0)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 font-mono text-sm tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="sim-shipping" className="block text-xs font-medium text-slate-700">
                  Shipping Cost ($)
                </label>
                <input
                  id="sim-shipping"
                  type="number"
                  min="0"
                  step="0.5"
                  value={shippingCost}
                  onChange={(e) => setShippingCost(Number(e.target.value) || 0)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 font-mono text-sm tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="sim-tax-prep" className="block text-xs font-medium text-slate-700">
                  Sales Tax &amp; Prep ($)
                </label>
                <input
                  id="sim-tax-prep"
                  type="number"
                  min="0"
                  step="0.5"
                  value={prepAndTaxCost}
                  onChange={(e) => setPrepAndTaxCost(Number(e.target.value) || 0)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 font-mono text-sm tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
            </div>

            {/* Fee Breakdown Ledger */}
            <div className="rounded-md border border-slate-200 divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-600">Gross Spread</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatCurrency(liveMetrics.grossSpread)}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-600">
                  Marketplace &amp; Payment Fees ({(marketplaceFeePct + paymentFeePct).toFixed(2)}% + {formatCurrency(fixedFee)})
                </span>
                <span className="font-mono tabular-nums text-slate-700">
                  -{formatCurrency(liveMetrics.marketplaceFeeAmount + liveMetrics.paymentFeeAmount + fixedFee)}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-600">Outbound Shipping + Tax/Prep</span>
                <span className="font-mono tabular-nums text-slate-700">
                  -{formatCurrency(shippingCost + prepAndTaxCost)}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2 bg-slate-50 font-semibold">
                <span className="text-slate-800">Net Profit ({formatPercent(liveMetrics.profitMarginPct)} margin)</span>
                <span
                  className={`font-mono tabular-nums ${
                    liveMetrics.netProfit > 0 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {liveMetrics.netProfit >= 0 ? '+' : ''}
                  {formatCurrency(liveMetrics.netProfit)}
                </span>
              </div>
            </div>
          </section>

          {/* Gemini Deep-Dive Risk & Comps Audit */}
          <section className="space-y-3 border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Gemini Live Risk &amp; Comps Audit
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Verify current sold comps, gating/return risks, and listing SEO.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunAudit}
                disabled={auditLoading}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{auditLoading ? 'Auditing…' : 'Run Gemini Audit'}</span>
              </button>
            </div>

            {auditError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                {auditError}
              </div>
            )}

            {auditResult && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-3 text-xs">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
                  <p className="text-slate-800 leading-relaxed">{auditResult.summary}</p>
                </div>

                {auditResult.recommendedMaxBuy !== null && (
                  <div className="flex items-center justify-between rounded border border-slate-200 bg-white px-3 py-2">
                    <span className="font-medium text-slate-600">Recommended Conservative Max Buy</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {formatCurrency(auditResult.recommendedMaxBuy)}
                    </span>
                  </div>
                )}

                <div>
                  <div className="font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    Risk Flags
                  </div>
                  <ul className="list-disc pl-5 space-y-1 text-slate-600">
                    {auditResult.riskFlags.map((flag, i) => (
                      <li key={i}>{flag}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div className="font-semibold text-slate-700 mb-0.5">Demand &amp; Sell-Through</div>
                  <p className="text-slate-600">{auditResult.demandNotes}</p>
                </div>

                {auditResult.suggestedListingTitle && (
                  <div className="rounded border border-slate-200 bg-white p-2.5">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold text-slate-700">Suggested Resale Listing Title</span>
                      <button
                        type="button"
                        onClick={() => handleCopyListingTitle(auditResult.suggestedListingTitle)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] hover:underline"
                      >
                        {copiedTitle ? (
                          <>
                            <Check className="h-3 w-3" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <p className="font-mono text-[12px] text-slate-800">
                      {auditResult.suggestedListingTitle}
                    </p>
                  </div>
                )}

                {auditResult.sources.length > 0 && (
                  <div>
                    <div className="font-semibold text-slate-700 mb-1">Audit Sources</div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      {auditResult.sources.slice(0, 5).map((src) => (
                        <a
                          key={src.uri}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline"
                        >
                          <span className="truncate max-w-[200px]">{src.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Direct & Grounding Links */}
          {(opportunity.sourceUrl || opportunity.targetUrl || opportunity.sources.length > 0) && (
            <section className="space-y-2 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Reference Links
              </h3>
              <div className="flex flex-wrap gap-3 text-xs">
                {opportunity.sourceUrl && (
                  <a
                    href={opportunity.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] hover:underline"
                  >
                    Source: {opportunity.sourceMarket}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
                {opportunity.targetUrl && (
                  <a
                    href={opportunity.targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] hover:underline"
                  >
                    Comps: {targetMarket}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={() => onToggleWatchlist(buildUpdatedOpp())}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
              isSaved
                ? 'border border-blue-200 bg-blue-50 text-[#1D4ED8] hover:bg-blue-100'
                : 'bg-[#1D4ED8] text-white hover:bg-blue-800'
            }`}
          >
            {isSaved ? (
              <>
                <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
                Saved in Watchlist
              </>
            ) : (
              <>
                <Bookmark className="h-4 w-4" aria-hidden="true" />
                Save to Watchlist
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
