import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_CONFIG, sanitizeConfig, type Campaign, type PublicConfig } from '@tpg/core';
import { hasBackend } from '@/config/owner';
import { publicRpc } from '@/lib/backend';
import { jsonStorage, PREFIX } from '@/lib/storage';

interface ConfigStore {
  config: PublicConfig;
  campaigns: Campaign[];
  refresh: () => Promise<void>;
}

/** Dashboard settings. The last good copy is kept, so the app opens the same way offline. */
export const useConfig = create<ConfigStore>()(
  persist(
    (set) => ({
      config: DEFAULT_CONFIG,
      campaigns: [],
      refresh: async () => {
        if (!hasBackend) return;
        try {
          const [config, campaigns] = await Promise.all([publicRpc<unknown>('get_public_config'), publicRpc<Campaign[]>('get_campaigns')]);
          set({ config: sanitizeConfig(config), campaigns: Array.isArray(campaigns) ? campaigns : [] });
        } catch { /* offline: keep what we have */ }
      },
    }),
    {
      name: `${PREFIX}config`, storage: jsonStorage,
      partialize: (s) => ({ config: s.config, campaigns: s.campaigns }),
      merge: (saved, current) => ({ ...current, ...(saved as object), config: sanitizeConfig((saved as Partial<ConfigStore> | undefined)?.config) }),
    },
  ),
);
