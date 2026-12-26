import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { applyStat, EMPTY_STATS, type LocalStats, type StatEvent } from '@tpg/core';
import { jsonStorage, PREFIX } from '@/lib/storage';

interface StatsStore { stats: LocalStats; add: (e: StatEvent) => void; reset: () => void }

export const useStats = create<StatsStore>()(
  persist(
    (set) => ({
      stats: EMPTY_STATS,
      add: (e) => set((s) => ({ stats: applyStat(s.stats, e) })),
      reset: () => set({ stats: EMPTY_STATS }),
    }),
    { name: `${PREFIX}stats`, storage: jsonStorage, version: 1, partialize: (s) => ({ stats: s.stats }) },
  ),
);
