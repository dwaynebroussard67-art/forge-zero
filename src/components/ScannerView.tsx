import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDownUp,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  CATEGORIES,
  MARKETPLACE_FEE_PRESETS,
  formatCurrency,
  formatPercent,
  summarizePortfolio,
  type EnrichedOpportunity,
  type GroundingSource,
  type OpportunityFilter,
} from '../lib/arbitrage';
import { QUICK_SCAN_PRESETS } from '../data/seedData';

interface ScannerViewProps {
  opportunities: EnrichedOpportunity[];
  totalUnfilteredCount: number;
  filter: OpportunityFilter;
  onFilterChange: (next: Partial<OpportunityFilter>) => void;
  onResetFilters: () => void;
  scanQuery: string;
  onScanQueryChange: (val: string) => void;
  scanTargetMarket: string;
  onScanTargetMarketChange: (val: string) => void;
  scanMaxBuy: string;
  onScanMaxBuyChange: (val: string) => void;
  isScanning: boolean;
  scanError: string | null;
  scanMeta: {
    lastQuery: string;
    scannedAt: string;
    groundingSources: GroundingSource[];
    searchQueries: string[];
  } | null;
  onRunScan: (override?: { query: string; category?: string; targetMarket?: string }) => void;
  watchlistIds: Set<string>;
  onToggleWatchlist: (opp: EnrichedOpportunity) => void;
  onInspect: (opp: EnrichedOpportunity) => void;
  hasSampleData: boolean;
}

function gradeStyles(grade: EnrichedOpportunity['metrics']['dealGrade']): string {
  switch (grade) {
    case 'A':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    case 'B':
      return 'bg-blue-50 text-blue-700 border border-blue-200';
    case 'C':
      return 'bg-amber-50 text-amber-700 border border-amber-200';
    default:
      return 'bg-red-50 text-red-700 border border-red-200';
  }
}

export function ScannerView({
  opportunities,
  totalUnfilteredCount,
  filter,
  onFilterChange,
  onResetFilters,
  scanQuery,
  onScanQueryChange,
  scanTargetMarket,
  onScanTargetMarketChange,
  scanMaxBuy,
  onScanMaxBuyChange,
  isScanning,
  scanError,
  scanMeta,
  onRunScan,
  watchlistIds,
  onToggleWatchlist,
  onInspect,
  hasSampleData,
}: ScannerViewProps) {
  const summary = summarizePortfolio(opportunities);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onRunScan();
  };

  return (
    <div className="space-y-5">
      {/* Live Gemini Search Discovery Bar */}
      <section
        aria-label="Live Gemini arbitrage scanner"
        className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <div>
            <h1 className="text-base font-semibold tracking-tight text-slate-900">
              Live Web Arbitrage Search
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Query live retail promotions, clearance drops, and resale marketplace comps via Gemini Search.
            </p>
          </div>
          {scanMeta && (
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              Last scan: {new Date(scanMeta.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="md:col-span-6">
            <label htmlFor="gemini-scan-query" className="sr-only">
              Product, brand, or niche to scan
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="gemini-scan-query"
                type="text"
                value={scanQuery}
                onChange={(e) => onScanQueryChange(e.target.value)}
                placeholder="e.g. Sony WH-1000XM5 open box, DeWalt 20V kits, LEGO Icons clearance..."
                className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="gemini-target-market" className="sr-only">
              Target resale marketplace
            </label>
            <select
              id="gemini-target-market"
              value={scanTargetMarket}
              onChange={(e) => onScanTargetMarketChange(e.target.value)}
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              {MARKETPLACE_FEE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.label}>
                  Sell: {preset.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="gemini-max-buy" className="sr-only">
              Max buy budget USD
            </label>
            <input
              id="gemini-max-buy"
              type="number"
              min="10"
              step="10"
              value={scanMaxBuy}
              onChange={(e) => onScanMaxBuyChange(e.target.value)}
              placeholder="Max buy $"
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={isScanning}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#1D4ED8] px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isScanning ? 'Scanning…' : 'Run Live Scan'}</span>
            </button>
          </div>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
          <span className="font-medium text-slate-600">Quick hunts:</span>
          {QUICK_SCAN_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={isScanning}
              onClick={() => {
                onScanQueryChange(preset.query);
                onScanTargetMarketChange(preset.targetMarket);
                onRunScan({
                  query: preset.query,
                  category: preset.category,
                  targetMarket: preset.targetMarket,
                });
              }}
              className="text-slate-600 underline decoration-slate-300 underline-offset-2 transition-colors hover:text-[#1D4ED8] hover:decoration-[#1D4ED8] disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {scanError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" aria-hidden="true" />
            <div className="flex-1">{scanError}</div>
          </div>
        )}
      </section>

      {/* KPI Strip — Single Elevation Divided Grid */}
      <section
        aria-label="Portfolio summary metrics"
        className="grid grid-cols-2 divide-y sm:divide-y-0 sm:grid-cols-4 sm:divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white"
      >
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Visible Spreads</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {summary.count}
            </span>
            <span className="text-xs text-slate-500">
              {summary.profitableCount} net-positive
            </span>
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Average Net ROI</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-semibold tabular-nums ${
                summary.avgRoiPct >= 20
                  ? 'text-emerald-700'
                  : summary.avgRoiPct > 0
                    ? 'text-slate-900'
                    : 'text-red-600'
              }`}
            >
              {formatPercent(summary.avgRoiPct)}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {formatPercent(summary.avgMarginPct)} margin
            </span>
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Top Single Flip</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums text-emerald-700">
              {formatCurrency(summary.topNetProfit)}
            </span>
            <span className="text-xs text-slate-500">after fees</span>
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Combined Est. Net</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {formatCurrency(summary.totalEstProfit)}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              on {formatCurrency(summary.totalCapitalRequired)}
            </span>
          </div>
        </div>
      </section>

      {/* Filter Toolbar & Opportunity Table */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filter listed opportunities"
                value={filter.search}
                onChange={(e) => onFilterChange({ search: e.target.value })}
                placeholder="Filter results by product, SKU, market..."
                className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by category"
              value={filter.category}
              onChange={(e) => onFilterChange({ category: e.target.value })}
              className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 focus:border-[#1D4ED8] focus:outline-none"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by minimum ROI"
              value={String(filter.minRoiPct)}
              onChange={(e) => onFilterChange({ minRoiPct: Number(e.target.value) })}
              className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="-100">Any ROI</option>
              <option value="10">ROI 10%+</option>
              <option value="20">ROI 20%+</option>
              <option value="30">ROI 30%+</option>
            </select>

            <select
              aria-label="Filter by demand velocity"
              value={filter.velocity}
              onChange={(e) =>
                onFilterChange({ velocity: e.target.value as OpportunityFilter['velocity'] })
              }
              className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="All">All Velocity</option>
              <option value="High">High Velocity</option>
              <option value="Medium">Medium Velocity</option>
              <option value="Low">Low Velocity</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="sort-opportunities" className="text-xs text-slate-500">
              Sort:
            </label>
            <select
              id="sort-opportunities"
              value={filter.sortBy}
              onChange={(e) =>
                onFilterChange({ sortBy: e.target.value as OpportunityFilter['sortBy'] })
              }
              className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="netProfit">Net Profit</option>
              <option value="roiPct">ROI %</option>
              <option value="grossSpread">Gross Spread</option>
              <option value="sourcePrice">Buy Price</option>
            </select>
            <button
              type="button"
              onClick={() =>
                onFilterChange({ sortDir: filter.sortDir === 'desc' ? 'asc' : 'desc' })
              }
              aria-label={`Toggle sort direction, currently ${filter.sortDir === 'desc' ? 'descending' : 'ascending'}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {hasSampleData && !scanMeta && (
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
            <span>
              Showing curated market benchmarks so you can test fee modeling and filters immediately. Run a live scan above to pull current web pricing via Gemini Search.
            </span>
          </div>
        )}

        {/* Loading Skeleton */}
        {isScanning ? (
          <div className="divide-y divide-slate-100" aria-busy="true" aria-label="Scanning live web prices">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 px-4 py-3.5 animate-pulse">
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-2/3 rounded bg-slate-200" />
                  <div className="h-3 w-1/3 rounded bg-slate-100" />
                </div>
                <div className="hidden sm:flex items-center gap-6">
                  <div className="h-4 w-16 rounded bg-slate-200" />
                  <div className="h-4 w-16 rounded bg-slate-200" />
                  <div className="h-4 w-16 rounded bg-slate-200" />
                  <div className="h-6 w-10 rounded bg-slate-200" />
                </div>
              </div>
            ))}
          </div>
        ) : opportunities.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-900">
              No arbitrage spreads match your current filters
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {totalUnfilteredCount > 0
                ? `${totalUnfilteredCount} opportunities are hidden by your active search or ROI thresholds.`
                : 'Run a live Gemini Search scan above to discover new cross-market spreads.'}
            </p>
            {totalUnfilteredCount > 0 && (
              <button
                type="button"
                onClick={onResetFilters}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pl-4 pr-3">Product &amp; Route</th>
                  <th className="px-3 py-2.5 text-right">Buy</th>
                  <th className="px-3 py-2.5 text-right">Target Sell</th>
                  <th className="hidden md:table-cell px-3 py-2.5 text-right">Fees &amp; Ship</th>
                  <th className="px-3 py-2.5 text-right">Net Profit</th>
                  <th className="px-3 py-2.5 text-right">ROI</th>
                  <th className="hidden sm:table-cell px-3 py-2.5 text-center">Grade</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {opportunities.map((opp) => {
                  const isSaved = watchlistIds.has(opp.id);
                  const isProfitable = opp.metrics.netProfit > 0;
                  return (
                    <tr
                      key={opp.id}
                      className="group transition-colors hover:bg-slate-50/90"
                    >
                      <td className="py-3 pl-4 pr-3 max-w-[340px]">
                        <button
                          type="button"
                          onClick={() => onInspect(opp)}
                          className="text-left font-medium text-slate-900 hover:text-[#1D4ED8] focus:outline-none focus:underline line-clamp-1"
                        >
                          {opp.title}
                        </button>
                        <div className="mt-0.5 text-xs text-slate-500 truncate">
                          <span>{opp.sourceMarket}</span>
                          <span className="mx-1 text-slate-400">→</span>
                          <span className="font-medium text-slate-700">{opp.targetMarket}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span>{opp.category}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span>{opp.demandVelocity} velocity</span>
                          {opp.isSample && (
                            <>
                              <span className="mx-1.5 text-slate-300">·</span>
                              <span className="text-slate-400">Benchmark</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-right font-mono text-[13px] tabular-nums text-slate-700 whitespace-nowrap">
                        {formatCurrency(opp.sourcePrice)}
                      </td>

                      <td className="px-3 py-3 text-right font-mono text-[13px] tabular-nums text-slate-900 font-medium whitespace-nowrap">
                        {formatCurrency(opp.targetPrice)}
                      </td>

                      <td className="hidden md:table-cell px-3 py-3 text-right font-mono text-[13px] tabular-nums text-slate-500 whitespace-nowrap">
                        -{formatCurrency(opp.metrics.totalFeesAndCosts)}
                      </td>

                      <td
                        className={`px-3 py-3 text-right font-mono text-[13px] font-semibold tabular-nums whitespace-nowrap ${
                          isProfitable ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {isProfitable ? '+' : ''}
                        {formatCurrency(opp.metrics.netProfit)}
                      </td>

                      <td
                        className={`px-3 py-3 text-right font-mono text-[13px] font-medium tabular-nums whitespace-nowrap ${
                          opp.metrics.roiPct >= 25
                            ? 'text-emerald-700'
                            : opp.metrics.roiPct > 0
                              ? 'text-slate-800'
                              : 'text-red-600'
                        }`}
                      >
                        {formatPercent(opp.metrics.roiPct)}
                      </td>

                      <td className="hidden sm:table-cell px-3 py-3 text-center">
                        <span
                          className={`inline-flex h-6 min-w-[26px] items-center justify-center rounded px-1.5 font-mono text-xs font-semibold ${gradeStyles(
                            opp.metrics.dealGrade
                          )}`}
                        >
                          {opp.metrics.dealGrade}
                        </span>
                      </td>

                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onInspect(opp)}
                            aria-label={`Inspect ${opp.title}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                          >
                            <span>Inspect</span>
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleWatchlist(opp)}
                            aria-label={
                              isSaved
                                ? `Remove ${opp.title} from watchlist`
                                : `Save ${opp.title} to watchlist`
                            }
                            aria-pressed={isSaved}
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                              isSaved
                                ? 'border-blue-200 bg-blue-50 text-[#1D4ED8]'
                                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                            }`}
                          >
                            {isSaved ? (
                              <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Grounding Citations Strip from Live Gemini Search */}
        {scanMeta && scanMeta.groundingSources.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Gemini Search Sources ({scanMeta.groundingSources.length})
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {scanMeta.groundingSources.slice(0, 8).map((src) => (
                <a
                  key={src.uri}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-[#1D4ED8] hover:underline max-w-[260px]"
                >
                  <span className="truncate">{src.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
