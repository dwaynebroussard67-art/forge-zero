import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface NewDealModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    category: string;
    targetAudience: string;
    outreachChannel: string;
    unitCost: number;
    quantity: number;
    supplierShipping: number;
    unitSellPrice: number;
  }) => void;
}

export const NewDealModal: React.FC<NewDealModalProps> = ({ isOpen, onClose, onCreate }) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [outreachChannel, setOutreachChannel] = useState('');
  const [unitCost, setUnitCost] = useState('50');
  const [quantity, setQuantity] = useState('10');
  const [supplierShipping, setSupplierShipping] = useState('40');
  const [unitSellPrice, setUnitSellPrice] = useState('95');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const costNum = Number(unitCost);
    const qtyNum = Number(quantity);
    const shipNum = Number(supplierShipping);
    const sellNum = Number(unitSellPrice);

    if (!trimmedTitle) {
      setError('Enter a deal or product title.');
      return;
    }
    if (!Number.isFinite(costNum) || costNum < 0) {
      setError('Unit buy cost must be $0 or greater.');
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum < 1) {
      setError('Batch quantity must be at least 1 unit.');
      return;
    }
    if (!Number.isFinite(sellNum) || sellNum <= 0) {
      setError('Buyer sell price must be greater than $0.');
      return;
    }

    setError('');
    onCreate({
      title: trimmedTitle,
      category: category.trim(),
      targetAudience: targetAudience.trim(),
      outreachChannel: outreachChannel.trim(),
      unitCost: costNum,
      quantity: Math.round(qtyNum),
      supplierShipping: Math.max(0, Number.isFinite(shipNum) ? shipNum : 0),
      unitSellPrice: sellNum,
    });

    setTitle('');
    setCategory('');
    setTargetAudience('');
    setOutreachChannel('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-deal-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="new-deal-modal-title" className="text-base font-bold text-slate-900">
              Start a New $0-Capital Deal
            </h2>
            <p className="text-xs text-slate-500">
              Define your buyers first, then verify the supplier math.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new deal dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="new-deal-title" className="block text-xs font-medium text-slate-700 mb-1">
                Product / Deal Title *
              </label>
              <input
                id="new-deal-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Commercial Patio Heaters (Bulk 10-Pack)"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label htmlFor="new-deal-category" className="block text-xs font-medium text-slate-700 mb-1">
                Buyer Niche / Category
              </label>
              <input
                id="new-deal-category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g., Local Restaurants"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="new-deal-channel" className="block text-xs font-medium text-slate-700 mb-1">
                Free Outreach Channel
              </label>
              <input
                id="new-deal-channel"
                type="text"
                value={outreachChannel}
                onChange={(e) => setOutreachChannel(e.target.value)}
                placeholder="e.g., Local walk-ins, Facebook"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="new-deal-audience" className="block text-xs font-medium text-slate-700 mb-1">
                Target Buyers (Step 1)
              </label>
              <input
                id="new-deal-audience"
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="Who already needs this and will pay upfront?"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="new-deal-cost" className="block text-xs font-medium text-slate-700 mb-1">
                Supplier Unit Cost ($)
              </label>
              <input
                id="new-deal-cost"
                type="number"
                min={0}
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="new-deal-sell" className="block text-xs font-medium text-slate-700 mb-1">
                Buyer Sell Price ($)
              </label>
              <input
                id="new-deal-sell"
                type="number"
                min={1}
                value={unitSellPrice}
                onChange={(e) => setUnitSellPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="new-deal-qty" className="block text-xs font-medium text-slate-700 mb-1">
                Batch Quantity
              </label>
              <input
                id="new-deal-qty"
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="new-deal-ship" className="block text-xs font-medium text-slate-700 mb-1">
                Supplier Shipping ($)
              </label>
              <input
                id="new-deal-ship"
                type="number"
                min={0}
                value={supplierShipping}
                onChange={(e) => setSupplierShipping(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              Create Deal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
