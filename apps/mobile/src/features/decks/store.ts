import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Deck } from '@tpg/core';
import { rpc } from '@/lib/backend';
import { jsonStorage, PREFIX } from '@/lib/storage';

interface DeckStore {
  decks: Deck[];
  save: (d: Deck) => void;
  saveMany: (d: Deck[]) => void;
  remove: (id: string) => void;
  /** Uploads a copy and returns its code. Nothing leaves the phone until this is called. */
  share: (d: Deck) => Promise<string>;
  unshare: (d: Deck) => Promise<void>;
}

export const useDecks = create<DeckStore>()(
  persist(
    (set, get) => ({
      decks: [],
      save: (d) => set((s) => ({ decks: s.decks.some((x) => x.id === d.id) ? s.decks.map((x) => (x.id === d.id ? d : x)) : [d, ...s.decks] })),
      saveMany: (d) => set((s) => ({ decks: [...d, ...s.decks] })),
      remove: (id) => set((s) => ({ decks: s.decks.filter((x) => x.id !== id) })),
      share: async (d) => {
        const code = await rpc<string>('share_deck', { p_name: d.name, p_cards: d.cards.map(({ name, difficulty, hint }) => ({ name, difficulty, hint: hint ?? '' })) });
        const now = get().decks.find((x) => x.id === d.id) ?? d;
        get().save({ ...now, shareCode: code });
        if (d.shareCode) void rpc('unshare_deck', { p_code: d.shareCode }).catch(() => {});
        return code;
      },
      unshare: async (d) => {
        if (d.shareCode) await rpc('unshare_deck', { p_code: d.shareCode });
        const { shareCode: _gone, ...rest } = get().decks.find((x) => x.id === d.id) ?? d;
        get().save(rest);
      },
    }),
    { name: `${PREFIX}decks`, storage: jsonStorage, version: 1, partialize: (s) => ({ decks: s.decks }) },
  ),
);
