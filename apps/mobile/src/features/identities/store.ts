import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import bundled from '@tpg/identities';
import type { Category, Identity } from '@tpg/core';
import { publicRpc } from '@/lib/backend';
import { PREFIX } from '@/lib/storage';
import { useConfig } from '@/features/remote/store';

interface Deck { version: number; categories: Category[]; identities: Identity[] }
const KEY = `${PREFIX}identities`;

interface IdentityStore extends Deck {
  load: () => Promise<void>;
  update: () => Promise<void>;
}

const usable = (d: unknown): d is Deck => {
  const x = d as Partial<Deck> | null;
  return !!x && Array.isArray(x.categories) && Array.isArray(x.identities) && x.identities.length >= 500 && x.categories.length > 0;
};

/** The built-in list works offline from first launch; edits made in the dashboard replace it later. */
export const useIdentities = create<IdentityStore>()((set, get) => ({
  ...(bundled as unknown as Deck),
  load: async () => {
    try {
      const saved: unknown = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null');
      if (usable(saved) && saved.version > get().version) set(saved);
    } catch { /* a damaged copy is ignored; the bundled list is still there */ }
  },
  update: async () => {
    const wanted = useConfig.getState().config.identityVersion;
    if (wanted === get().version || wanted <= 1) return;
    try {
      const fresh = await publicRpc<unknown>('get_identity_deck');
      if (!usable(fresh)) return;
      set(fresh);
      await AsyncStorage.setItem(KEY, JSON.stringify(fresh));
    } catch { /* try again next launch */ }
  },
}));
