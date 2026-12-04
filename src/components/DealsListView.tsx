import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { Deal } from '../types/deal';
import {
  calculateBuyerFundingProgress,
  calculateDealMath,
  formatCurrency,
  formatPercent,
} from '../utils/dealMath';

interface DealsListViewProps {
  deals: Deal[];
  activeDealId: string;
  onOpenDeal: (dealId: string, view: 'calculator' | 'workflow') => void;
  onDeleteDeal: (dealId: string) => void;
  onOpenNewDealModal: () => void;
  onResetDemoData: () => void;
}

type DealFilter = 'all' | 'viable' | 'shortfall' | 'funded';

export const DealsListView: React.FC<DealsListViewProps> = ({
  deals,
  activeDealId,
  onOpenDeal,
  onDeleteDeal,
  onOpenNewDealModal,
  onResetDemoData,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<DealFilter>('all');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deals
      .map((deal) => ({
        deal,
        math: calculateDealMath(deal.financials),
        funding: calculateBuyerFundingProgress(deal.buyers, deal.financials),
      }))
      .filter(({ deal, math, funding }) => {
        if (filter === 'viable' && !math.isZeroCapitalViable) return false;
        if (filter === 'shortfall' && math.isZeroCapitalViable) return false;
        if (filter === 'funded' && !funding.canPlaceSupplierOrder) return false;
        if (!q) return true;
        return (
          deal.title.toLowerCase().includes(q) ||
          deal.category.toLowerCase().includes(q) ||
          deal.research.targetAudience.toLowerCase().includes(q)
        );
      });
  }, [deals, search, filter]);

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Zero-Capital Deal Portfolio
            </h1>
            <p className="mt-0.5 text-sm text-slate-600">
              Compare every buyer-first deal on cash required, supplier funding progress, and net profit.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewDealModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            New Deal
          </button>
        </div>

        {/* Search & Filter Controls */}
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="relative w-full lg:max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="deals-list-search" className="sr-only">
              Search deals
            </label>
            <input
              id="deals-list-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search deal title or buyer niche..."
              className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div
            role="group"
            aria-label="Filter deals by zero-capital status"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
          >
            {(
              [
                ['all', 'All Deals'],
                ['viable', '$0 Viable'],
                ['shortfall', 'Needs Math Fix'],
                ['funded', 'Ready to Order'],
              ] as [DealFilter, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              {deals.length === 0 ? 'No deals created yet' : 'No deals match your filter'}
            </p>
            <p className="text-xs text-slate-500">
              {deals.length === 0
                ? 'Start a new buyer-first deal or restore the sample deals to test the math.'
                : 'Clear your filters to see all active deals.'}
            </p>
            <div className="flex items-center justify-center gap-3 pt-1">
              {deals.length === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenNewDealModal}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    Create New Deal
                  </button>
                  <button
                    type="button"
                    onClick={onResetDemoData}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Restore Sample Deals
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-3">Deal</th>
                  <th className="py-3 px-3 whitespace-nowrap">Math Check</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Your Cash Needed</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Buyer Funded</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Net Profit</th>
                  <th className="py-3 pl-3 pr-6 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {rows.map(({ deal, math, funding }) => (
                  <tr
                    key={deal.id}
                    className={`transition-colors ${
                      deal.id === activeDealId ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <td className="py-3.5 pl-6 pr-3">
                      <button
                        type="button"
                        onClick={() => onOpenDeal(deal.id, 'calculator')}
                        className="font-semibold text-slate-900 hover:text-blue-700 text-left"
                      >
                        {deal.title}
                      </button>
                      <div className="text-xs text-slate-500">
                        {deal.category} <span aria-hidden="true">·</span> Step {deal.activeStep} of 4{' '}
                        <span aria-hidden="true">·</span> {deal.buyers.length} buyers
                      </div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap text-xs font-medium">
                      {math.isZeroCapitalViable ? (
                        <span className="text-emerald-700">$0 Viable</span>
                      ) : (
                        <span className="text-red-700">Shortfall</span>
                      )}
                    </td>
                    <td
                      className={`py-3.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        math.ownCashRequired > 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatCurrency(math.ownCashRequired)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className={
                          funding.canPlaceSupplierOrder
                            ? 'text-emerald-700 font-semibold'
                            : 'text-slate-700'
                        }
                      >
                        {formatPercent(funding.fundedPercent, 0)}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatCurrency(math.netProfit)}
                    </td>
                    <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onOpenDeal(deal.id, 'calculator')}
                          className="text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline"
                        >
                          Math
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenDeal(deal.id, 'workflow')}
                          className="text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline"
                        >
                          Workflow
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDeal(deal.id)}
                          aria-label={`Delete ${deal.title}`}
                          className="p-1 text-slate-400 hover:text-red-700 rounded transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
