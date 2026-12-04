import React, { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { BuyerRecord, BuyerStatus, Deal } from '../types/deal';
import { formatCurrency } from '../utils/dealMath';

interface BuyerLedgerViewProps {
  deals: Deal[];
  onSelectDealWorkflow: (dealId: string) => void;
  onUpdateBuyer: (dealId: string, buyerId: string, patch: Partial<BuyerRecord>) => void;
  onDeleteBuyer: (dealId: string, buyerId: string) => void;
}

type StatusFilter = 'all' | BuyerStatus;

const STATUS_LABELS: Record<BuyerStatus, string> = {
  lead: 'Lead',
  committed: 'Committed',
  deposit_paid: 'Deposit Paid',
  paid_full: 'Paid in Full',
};

export const BuyerLedgerView: React.FC<BuyerLedgerViewProps> = ({
  deals,
  onSelectDealWorkflow,
  onUpdateBuyer,
  onDeleteBuyer,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const allEntries = useMemo(() => {
    return deals.flatMap((deal) =>
      deal.buyers.map((buyer) => ({
        deal,
        buyer,
      }))
    );
  }, [deals]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEntries.filter(({ deal, buyer }) => {
      if (statusFilter !== 'all' && buyer.status !== statusFilter) return false;
      if (!q) return true;
      return (
        buyer.name.toLowerCase().includes(q) ||
        buyer.channel.toLowerCase().includes(q) ||
        buyer.contact.toLowerCase().includes(q) ||
        deal.title.toLowerCase().includes(q)
      );
    });
  }, [allEntries, search, statusFilter]);

  const totals = useMemo(() => {
    let collected = 0;
    let committed = 0;
    let leads = 0;
    for (const { buyer } of allEntries) {
      const fullVal = buyer.units * buyer.agreedUnitPrice;
      if (buyer.status === 'paid_full' || buyer.status === 'deposit_paid') {
        collected += buyer.amountPaid;
        if (buyer.status === 'deposit_paid') {
          committed += Math.max(0, fullVal - buyer.amountPaid);
        }
      } else if (buyer.status === 'committed') {
        committed += fullVal;
      } else {
        leads += 1;
      }
    }
    return { collected, committed, leads };
  }, [allEntries]);

  const handleStatusChange = (deal: Deal, buyer: BuyerRecord, nextStatus: BuyerStatus) => {
    const fullTotal = buyer.units * buyer.agreedUnitPrice;
    let nextPaid = buyer.amountPaid;
    if (nextStatus === 'paid_full' && nextPaid < fullTotal) {
      nextPaid = fullTotal;
    } else if (nextStatus === 'deposit_paid' && nextPaid === 0) {
      const depPct = Math.max(50, deal.financials.buyerDepositPercent) / 100;
      nextPaid = Math.round(fullTotal * depPct * 100) / 100;
    } else if (nextStatus === 'lead' || nextStatus === 'committed') {
      nextPaid = 0;
    }
    onUpdateBuyer(deal.id, buyer.id, { status: nextStatus, amountPaid: nextPaid });
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Buyer Ledger Across All Deals
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Track every buyer lead, commitment, and cleared prepayment funding your orders.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Gross Buyer Cash Collected</p>
            <p className="mt-1 text-2xl font-mono font-semibold tabular-nums text-emerald-700">
              {formatCurrency(totals.collected)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Committed Unpaid Pipeline</p>
            <p className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {formatCurrency(totals.committed)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Total Logged Buyers</p>
            <p className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {allEntries.length}{' '}
              <span className="text-xs font-sans font-normal text-slate-500">
                ({totals.leads} open leads)
              </span>
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Toolbar: Search + Segmented Status Filter */}
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="relative w-full lg:max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="buyer-ledger-search" className="sr-only">
              Search buyers or deals
            </label>
            <input
              id="buyer-ledger-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search buyer, channel, or deal..."
              className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div
            role="group"
            aria-label="Filter buyers by payment status"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
          >
            {(
              [
                ['all', 'All'],
                ['paid_full', 'Paid in Full'],
                ['deposit_paid', 'Deposit Paid'],
                ['committed', 'Committed'],
                ['lead', 'Leads'],
              ] as [StatusFilter, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">No buyers match your current filter</p>
            <p className="text-xs text-slate-500">
              Try clearing your search term or switching to another payment status.
            </p>
            {(search || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                }}
                className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-3">Buyer</th>
                  <th className="py-3 px-3">Deal</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Units</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Paid</th>
                  <th className="py-3 px-3 whitespace-nowrap">Status</th>
                  <th className="py-3 pl-3 pr-6 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map(({ deal, buyer }) => (
                  <tr key={buyer.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 pl-6 pr-3">
                      <div className="font-medium text-slate-900">{buyer.name}</div>
                      <div className="text-xs text-slate-500">
                        {buyer.channel} <span aria-hidden="true">·</span> {buyer.contact}
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <button
                        type="button"
                        onClick={() => onSelectDealWorkflow(deal.id)}
                        className="text-sm font-medium text-blue-700 hover:text-blue-900 hover:underline text-left"
                      >
                        {deal.title}
                      </button>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {buyer.units}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatCurrency(buyer.amountPaid)}
                    </td>
                    <td className="py-3.5 px-3">
                      <select
                        aria-label={`Update status for ${buyer.name}`}
                        value={buyer.status}
                        onChange={(e) =>
                          handleStatusChange(deal, buyer, e.target.value as BuyerStatus)
                        }
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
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
                        onClick={() => onDeleteBuyer(deal.id, buyer.id)}
                        aria-label={`Delete ${buyer.name}`}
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
      </section>
    </div>
  );
};
