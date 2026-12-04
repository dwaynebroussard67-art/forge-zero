import {
  Bookmark,
  Calculator,
  Radar,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { CATEGORIES } from '../lib/arbitrage';

export type ActiveTab = 'scanner' | 'watchlist' | 'profiles' | 'calculator';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  opportunityCount: number;
  watchlistCount: number;
  activeProfileCount: number;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  opportunityCount,
  watchlistCount,
  activeProfileCount,
  selectedCategory,
  onSelectCategory,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof Radar;
    count?: number;
  }> = [
    { id: 'scanner', label: 'Opportunity Scanner', icon: Radar, count: opportunityCount },
    { id: 'watchlist', label: 'Watchlist Pipeline', icon: Bookmark, count: watchlistCount },
    { id: 'profiles', label: 'Scan Profiles', icon: SlidersHorizontal, count: activeProfileCount },
    { id: 'calculator', label: 'Spread Calculator', icon: Calculator },
  ];

  const handleTabClick = (tab: ActiveTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const handleCategoryClick = (category: string) => {
    onSelectCategory(category);
    onSelectTab('scanner');
    onCloseMobile();
  };

  const content = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex h-14 items-center justify-between px-4 border-b border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#0F172A] text-white">
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 17l5-5 4 4 7-9" />
              <path d="M15 7h5v5" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-[#0F172A]">
              Arbitrage Engine
            </div>
            <div className="truncate text-[11px] font-medium text-slate-500">
              Cross-Market Spread Desk
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="px-3 py-4 space-y-1">
        <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Workspace
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleTabClick(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex-1 overflow-y-auto px-3 py-2 border-t border-slate-100">
        <div className="px-2 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Market Sectors
        </div>
        <ul className="space-y-0.5">
          {CATEGORIES.map((category) => {
            const isSelected = activeTab === 'scanner' && selectedCategory === category;
            return (
              <li key={category}>
                <button
                  type="button"
                  onClick={() => handleCategoryClick(category)}
                  className={`flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                    isSelected
                      ? 'bg-blue-50 font-semibold text-[#1D4ED8]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="truncate">{category}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
        <div className="font-medium text-slate-700">Gemini Search Grounding</div>
        <div className="mt-0.5 text-[11px] text-slate-500">
          Live cross-retailer price discovery &amp; fee modeling
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-[248px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full shadow-xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
