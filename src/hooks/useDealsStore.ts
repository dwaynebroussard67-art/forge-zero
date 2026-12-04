import { useCallback, useEffect, useState } from 'react';
import {
  BuyerRecord,
  BuyerResearchNotes,
  Deal,
  DealFinancials,
  DealWorkflowStep,
  LegalAgreementConfig,
} from '../types/deal';
import { getDefaultAgreement } from '../utils/dealMath';
import { SEED_DEALS } from '../data/seedDeals';

const STORAGE_KEY = 'floatzero_deals_v1';
const ACTIVE_DEAL_KEY = 'floatzero_active_deal_v1';

function loadInitialDeals(): Deal[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED_DEALS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return SEED_DEALS;
  } catch {
    return SEED_DEALS;
  }
}

function loadInitialActiveDealId(deals: Deal[]): string {
  try {
    const saved = window.localStorage.getItem(ACTIVE_DEAL_KEY);
    if (saved && deals.some((d) => d.id === saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return deals[0]?.id ?? '';
}

export function useDealsStore() {
  const [deals, setDeals] = useState<Deal[]>(() => loadInitialDeals());
  const [activeDealId, setActiveDealId] = useState<string>(() =>
    loadInitialActiveDealId(loadInitialDeals())
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(deals));
    } catch {
      // ignore quota errors
    }
  }, [deals]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_DEAL_KEY, activeDealId);
    } catch {
      // ignore quota errors
    }
  }, [activeDealId]);

  const activeDeal = deals.find((d) => d.id === activeDealId) ?? deals[0] ?? null;

  const updateFinancials = useCallback(
    (dealId: string, patch: Partial<DealFinancials>) => {
      setDeals((prev) =>
        prev.map((d) =>
          d.id === dealId ? { ...d, financials: { ...d.financials, ...patch } } : d
        )
      );
    },
    []
  );

  const updateResearch = useCallback(
    (dealId: string, patch: Partial<BuyerResearchNotes>) => {
      setDeals((prev) =>
        prev.map((d) =>
          d.id === dealId ? { ...d, research: { ...d.research, ...patch } } : d
        )
      );
    },
    []
  );

  const updateAgreement = useCallback(
    (dealId: string, patch: Partial<LegalAgreementConfig>) => {
      setDeals((prev) =>
        prev.map((d) =>
          d.id === dealId
            ? { ...d, agreement: { ...getDefaultAgreement(d), ...patch } }
            : d
        )
      );
    },
    []
  );

  const setDealStep = useCallback((dealId: string, step: DealWorkflowStep) => {
    setDeals((prev) =>
      prev.map((d) => (d.id === dealId ? { ...d, activeStep: step } : d))
    );
  }, []);

  const toggleSupplierOrderPlaced = useCallback((dealId: string, placed: boolean) => {
    setDeals((prev) =>
      prev.map((d) => (d.id === dealId ? { ...d, supplierOrderPlaced: placed } : d))
    );
  }, []);

  const addBuyer = useCallback((dealId: string, buyer: Omit<BuyerRecord, 'id' | 'updatedAt'>) => {
    const newBuyer: BuyerRecord = {
      ...buyer,
      id: `buyer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setDeals((prev) =>
      prev.map((d) => (d.id === dealId ? { ...d, buyers: [newBuyer, ...d.buyers] } : d))
    );
  }, []);

  const updateBuyer = useCallback(
    (dealId: string, buyerId: string, patch: Partial<BuyerRecord>) => {
      setDeals((prev) =>
        prev.map((d) =>
          d.id === dealId
            ? {
                ...d,
                buyers: d.buyers.map((b) =>
                  b.id === buyerId
                    ? { ...b, ...patch, updatedAt: new Date().toISOString().slice(0, 10) }
                    : b
                ),
              }
            : d
        )
      );
    },
    []
  );

  const deleteBuyer = useCallback((dealId: string, buyerId: string) => {
    setDeals((prev) =>
      prev.map((d) =>
        d.id === dealId ? { ...d, buyers: d.buyers.filter((b) => b.id !== buyerId) } : d
      )
    );
  }, []);

  const createDeal = useCallback(
    (payload: {
      title: string;
      category: string;
      targetAudience: string;
      outreachChannel: string;
      unitCost: number;
      quantity: number;
      supplierShipping: number;
      unitSellPrice: number;
    }) => {
      const id = `deal-${Date.now()}`;
      const newDeal: Deal = {
        id,
        title: payload.title.trim(),
        category: payload.category.trim() || 'General Brokerage',
        activeStep: 1,
        supplierOrderPlaced: false,
        createdAt: new Date().toISOString().slice(0, 10),
        financials: {
          unitCost: payload.unitCost,
          quantity: payload.quantity,
          supplierShipping: payload.supplierShipping,
          otherFixedCosts: 0,
          unitSellPrice: payload.unitSellPrice,
          buyerDepositPercent: 100,
          supplierDepositPercent: 100,
          paymentMethod: 'direct_wire',
          feePercent: 0,
          fixedFeePerTx: 0,
          payoutHoldDays: 0,
          supplierPaymentDay: 1,
          deliveryDay: 7,
          targetBuyerCount: Math.min(payload.quantity, 5),
        },
        research: {
          targetAudience: payload.targetAudience.trim() || 'Direct local buyers',
          outreachChannel: payload.outreachChannel.trim() || 'Direct outreach',
          demandProof: '',
          maxWillingPrice: payload.unitSellPrice,
          supplierName: '',
          supplierLeadTimeDays: 5,
          supplierTermsNote: 'Paid strictly after buyer funds clear.',
        },
        buyers: [],
      };
      setDeals((prev) => [newDeal, ...prev]);
      setActiveDealId(id);
      return newDeal;
    },
    []
  );

  const deleteDeal = useCallback(
    (dealId: string) => {
      setDeals((prev) => {
        const remaining = prev.filter((d) => d.id !== dealId);
        if (dealId === activeDealId) {
          setActiveDealId(remaining[0]?.id ?? '');
        }
        return remaining;
      });
    },
    [activeDealId]
  );

  const resetDemoData = useCallback(() => {
    setDeals(SEED_DEALS);
    setActiveDealId(SEED_DEALS[0].id);
  }, []);

  return {
    deals,
    activeDeal,
    activeDealId,
    setActiveDealId,
    updateFinancials,
    updateResearch,
    updateAgreement,
    setDealStep,
    toggleSupplierOrderPlaced,
    addBuyer,
    updateBuyer,
    deleteBuyer,
    createDeal,
    deleteDeal,
    resetDemoData,
  };
}
