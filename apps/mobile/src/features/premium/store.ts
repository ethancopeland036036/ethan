import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { hasFeature, isPremium, NO_ENTITLEMENT, refreshEntitlement, restorePurchases, type Entitlement, type PremiumFeature, type PurchaseResult } from '@tpg/core';
import { usePrefs } from '@/features/prefs/store';
import { useConfig } from '@/features/remote/store';
import { jsonStorage, PREFIX } from '@/lib/storage';
import { billing } from './billing';

interface PremiumStore {
  entitlement: Entitlement;
  refresh: () => Promise<void>;
  buy: (productId: string) => Promise<PurchaseResult>;
  restore: () => Promise<'restored' | 'none' | 'failed'>;
}

export const usePremiumStore = create<PremiumStore>()(
  persist(
    (set, get) => ({
      entitlement: NO_ENTITLEMENT,
      refresh: async () => { set({ entitlement: await refreshEntitlement(billing, get().entitlement) }); },
      buy: async (id) => {
        const r = await billing.purchase(id);
        if (r.entitlement) set({ entitlement: r.entitlement });
        return r.result;
      },
      restore: async () => {
        const r = await restorePurchases(billing, get().entitlement);
        set({ entitlement: r.entitlement });
        return r.status;
      },
    }),
    { name: `${PREFIX}premium`, storage: jsonStorage, partialize: (s) => ({ entitlement: s.entitlement }) },
  ),
);

export const premiumNow = () => isPremium(usePremiumStore.getState().entitlement, Date.now());
export const usePremium = () => usePremiumStore((s) => isPremium(s.entitlement, Date.now()));

/** True when a feature is open: owned, free by dashboard setting, or (styles only) earned by a rewarded ad. */
export function useFeature(f: PremiumFeature): boolean {
  const premium = usePremium();
  const config = useConfig((s) => s.config);
  const reward = usePrefs((s) => s.rewardUntil > Date.now());
  return hasFeature(f, config, premium) || (f === 'themes' && reward);
}
