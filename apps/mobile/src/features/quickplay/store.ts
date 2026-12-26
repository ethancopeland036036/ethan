import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { buildPool, drawCard, type Card } from '@tpg/core';
import { rng } from '@/lib/random';
import { jsonStorage, PREFIX } from '@/lib/storage';
import { useDecks } from '@/features/decks/store';
import { useIdentities } from '@/features/identities/store';
import { usePrefs } from '@/features/prefs/store';
import { useStats } from '@/features/stats/store';

interface QuickPlay {
  current: Card | null;
  revealed: boolean;
  hints: number;
  used: string[];
  guessed: string[];
  skipped: number;
  active: boolean;
  start: () => boolean;
  next: () => boolean;
  skip: () => void;
  correct: () => void;
  markRevealed: () => void;
  hint: () => void;
  finish: () => void;
}

export const selectionPool = () => {
  const { identities, categories } = useIdentities.getState();
  return buildPool(usePrefs.getState().selection, identities, categories, useDecks.getState().decks);
};

/** Works entirely on the phone. Remembers who has come up so nobody repeats between sessions. */
export const useQuickPlay = create<QuickPlay>()(
  persist(
    (set, get) => ({
      current: null, revealed: false, hints: 0, used: [], guessed: [], skipped: 0, active: false,
      start: () => {
        set({ guessed: [], skipped: 0 });
        const ok = get().next();
        if (ok) { set({ active: true }); useStats.getState().add({ type: 'game' }); }
        return ok;
      },
      next: () => {
        const d = drawCard(selectionPool(), new Set(get().used), rng, get().current?.key);
        if (!d) return false;
        const used = d.recycled ? [d.card.key] : [...get().used, d.card.key].slice(-6000);
        set({ current: d.card, revealed: false, hints: 0, used });
        return true;
      },
      skip: () => { useStats.getState().add({ type: 'skipped' }); set((s) => ({ skipped: s.skipped + 1 })); get().next(); },
      correct: () => {
        const c = get().current;
        if (!c) return;
        useStats.getState().add({ type: 'guessed', difficulty: c.difficulty });
        set((s) => ({ guessed: [...s.guessed, c.name], current: null }));
      },
      markRevealed: () => set({ revealed: true }),
      hint: () => set((s) => ({ hints: s.hints + 1 })),
      finish: () => set({ active: false, current: null }),
    }),
    { name: `${PREFIX}quickplay`, storage: jsonStorage, partialize: (s) => ({ used: s.used }) },
  ),
);
