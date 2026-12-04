import React, { useState } from 'react';
import {
  Briefcase,
  Calculator,
  ListChecks,
  Menu,
  Plus,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import { useDealsStore } from './hooks/useDealsStore';
import { calculateDealMath } from './utils/dealMath';
import { CalculatorView } from './components/CalculatorView';
import { WorkflowView } from './components/WorkflowView';
import { BuyerLedgerView } from './components/BuyerLedgerView';
import { DealsListView } from './components/DealsListView';
import { NewDealModal } from './components/NewDealModal';

type WorkspaceView = 'calculator' | 'workflow' | 'buyers' | 'deals';

const VIEW_LABELS: Record<WorkspaceView, string> = {
  calculator: 'Deal Calculator',
  workflow: '4-Step Workflow',
  buyers: 'Buyer Ledger',
  deals: 'All Deals',
};

export default function App() {
  const store = useDealsStore();
  const [activeView, setActiveView] = useState<WorkspaceView>('calculator');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newDealOpen, setNewDealOpen] = useState(false);

  const navItems: { id: WorkspaceView; label: string; icon: React.ReactNode }[] = [
    { id: 'calculator', label: 'Deal Calculator', icon: <Calculator className="w-4 h-4" aria-hidden="true" /> },
    { id: 'workflow', label: '4-Step Workflow', icon: <ListChecks className="w-4 h-4" aria-hidden="true" /> },
    { id: 'buyers', label: 'Buyer Ledger', icon: <Users className="w-4 h-4" aria-hidden="true" /> },
    { id: 'deals', label: 'All Deals', icon: <Briefcase className="w-4 h-4" aria-hidden="true" /> },
  ];

  const handleSelectNav = (view: WorkspaceView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
  };

  const handleSelectDeal = (dealId: string, targetView?: WorkspaceView) => {
    store.setActiveDealId(dealId);
    if (targetView) {
      setActiveView(targetView);
    }
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
        <span className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap">
          FloatZero
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Primary Workspace Navigation */}
      <nav aria-label="Workspace navigation" className="p-3 space-y-1">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Deals Switcher */}
      <div className="px-4 pt-4 pb-2 border-t border-slate-200 mt-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-500">Your Deals</h2>
          <span className="text-xs font-mono text-slate-400 tabular-nums">{store.deals.length}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-1">
        {store.deals.map((deal) => {
          const math = calculateDealMath(deal.financials);
          const isSelected = deal.id === store.activeDeal?.id;
          return (
            <button
              key={deal.id}
              type="button"
              onClick={() =>
                handleSelectDeal(
                  deal.id,
                  activeView === 'buyers' || activeView === 'deals' ? 'calculator' : undefined
                )
              }
              className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                isSelected
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <div className="text-sm font-medium truncate">{deal.title}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs">
                <span className={math.isZeroCapitalViable ? 'text-emerald-700' : 'text-red-700'}>
                  {math.isZeroCapitalViable ? '$0 Viable' : 'Shortfall'}
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="text-slate-500">Step {deal.activeStep}/4</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Footer Action */}
      <div className="p-3 border-t border-slate-200">
        <button
          type="button"
          onClick={() => {
            store.resetDemoData();
            setMobileMenuOpen(false);
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset Sample Deals
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full border-r border-slate-200 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumbs Left, Primary CTA Right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0 overflow-hidden">
              <span className="font-display font-bold text-slate-900 lg:hidden whitespace-nowrap shrink-0">
                FloatZero
              </span>
              <span className="text-slate-300 lg:hidden shrink-0" aria-hidden="true">/</span>
              {store.activeDeal && (activeView === 'calculator' || activeView === 'workflow') ? (
                <>
                  <span className="hidden sm:inline text-slate-500 truncate max-w-[240px]">
                    {store.activeDeal.title}
                  </span>
                  <span className="hidden sm:inline text-slate-300 shrink-0" aria-hidden="true">/</span>
                  <span className="font-medium text-slate-900 truncate">
                    {VIEW_LABELS[activeView]}
                  </span>
                </>
              ) : (
                <span className="font-medium text-slate-900 truncate">
                  {VIEW_LABELS[activeView]}
                </span>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setNewDealOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              New Deal
            </button>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {!store.activeDeal && (activeView === 'calculator' || activeView === 'workflow') ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
              <h1 className="text-lg font-bold text-slate-900">No active deal selected</h1>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Create a buyer-first deal or restore the sample deals to run the zero-capital cash math.
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setNewDealOpen(true)}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  Create New Deal
                </button>
                <button
                  type="button"
                  onClick={store.resetDemoData}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Restore Sample Deals
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeView === 'calculator' && store.activeDeal && (
                <CalculatorView
                  deal={store.activeDeal}
                  onUpdateFinancials={(patch) => store.updateFinancials(store.activeDeal!.id, patch)}
                  onGoToWorkflow={() => setActiveView('workflow')}
                />
              )}

              {activeView === 'workflow' && store.activeDeal && (
                <WorkflowView
                  deal={store.activeDeal}
                  onSetStep={(step) => store.setDealStep(store.activeDeal!.id, step)}
                  onUpdateResearch={(patch) => store.updateResearch(store.activeDeal!.id, patch)}
                  onUpdateFinancials={(patch) => store.updateFinancials(store.activeDeal!.id, patch)}
                  onUpdateAgreement={(patch) => store.updateAgreement(store.activeDeal!.id, patch)}
                  onAddBuyer={(buyer) => store.addBuyer(store.activeDeal!.id, buyer)}
                  onUpdateBuyer={(buyerId, patch) =>
                    store.updateBuyer(store.activeDeal!.id, buyerId, patch)
                  }
                  onDeleteBuyer={(buyerId) => store.deleteBuyer(store.activeDeal!.id, buyerId)}
                  onToggleOrderPlaced={(placed) =>
                    store.toggleSupplierOrderPlaced(store.activeDeal!.id, placed)
                  }
                  onOpenCalculator={() => setActiveView('calculator')}
                />
              )}

              {activeView === 'buyers' && (
                <BuyerLedgerView
                  deals={store.deals}
                  onSelectDealWorkflow={(dealId) => {
                    store.setActiveDealId(dealId);
                    store.setDealStep(dealId, 3);
                    setActiveView('workflow');
                  }}
                  onUpdateBuyer={store.updateBuyer}
                  onDeleteBuyer={store.deleteBuyer}
                />
              )}

              {activeView === 'deals' && (
                <DealsListView
                  deals={store.deals}
                  activeDealId={store.activeDeal?.id ?? ''}
                  onOpenDeal={(dealId, view) => handleSelectDeal(dealId, view)}
                  onDeleteDeal={store.deleteDeal}
                  onOpenNewDealModal={() => setNewDealOpen(true)}
                  onResetDemoData={store.resetDemoData}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Create New Deal Dialog */}
      <NewDealModal
        isOpen={newDealOpen}
        onClose={() => setNewDealOpen(false)}
        onCreate={(payload) => {
          store.createDeal(payload);
          setActiveView('calculator');
        }}
      />
    </div>
  );
}
