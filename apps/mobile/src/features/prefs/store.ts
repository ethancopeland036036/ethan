import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_RULES, type ContentSelection, type RulePreset, type Rules } from '@tpg/core';
import { jsonStorage, PREFIX } from '@/lib/storage';

export type DisplayFont = 'condensed' | 'clean' | 'serif' | 'round';
export interface DisplayPrefs {
  mode: 'text' | 'photo';
  orientation: 'auto' | 'portrait' | 'landscape';
  /** 0.5 to 1. 1 fills the screen. */
  scale: number;
  font: DisplayFont;
  styleId: string;
  maxBrightness: boolean;
  countdown: 0 | 3 | 5;
  hideOn: 'tap' | 'double' | 'hold';
  haptics: boolean;
}

interface Prefs {
  themeMode: 'dark' | 'light' | 'system';
  nickname: string;
  display: DisplayPrefs;
  selection: ContentSelection;
  /** Last rules used, or null to follow the owner's default rules. */
  rules: Rules | null;
  presets: RulePreset[];
  dismissedAnnouncement: string;
  /** Premium display styles are open until this time after a rewarded ad. */
  rewardUntil: number;
  set: (p: Partial<Omit<Prefs, 'set' | 'setDisplay'>>) => void;
  setDisplay: (p: Partial<DisplayPrefs>) => void;
}

export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      themeMode: 'dark',
      nickname: '',
      display: { mode: 'text', orientation: 'auto', scale: 1, font: 'condensed', styleId: 'black', maxBrightness: true, countdown: 3, hideOn: 'tap', haptics: true },
      selection: { categoryIds: ['all_athletes', 'actors', 'all_musicians', 'all_fictional'], difficulties: ['easy'], deckIds: [] },
      rules: null,
      presets: [],
      dismissedAnnouncement: '',
      rewardUntil: 0,
      set: (p) => set(p),
      setDisplay: (p) => set((s) => ({ display: { ...s.display, ...p } })),
    }),
    {
      name: `${PREFIX}prefs`, storage: jsonStorage, version: 1,
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<Prefs>;
        return { ...current, ...s, display: { ...current.display, ...s.display }, rules: s.rules ? { ...DEFAULT_RULES, ...s.rules } : null };
      },
    },
  ),
);
