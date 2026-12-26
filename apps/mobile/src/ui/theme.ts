import { useColorScheme } from 'react-native';
import { useConfig } from '@/features/remote/store';
import { usePrefs } from '@/features/prefs/store';

/** Design tokens. The dashboard can override gold, goldSoft, background and surface. */
const dark = {
  mode: 'dark' as 'dark' | 'light',
  bg: '#000000',
  surface: '#141414',
  raised: '#1F1F1F',
  line: '#2B2B2B',
  gold: '#D4AF37',
  goldSoft: '#F5D77A',
  /** Gold used for text and icons. Darker in light mode so it stays readable. */
  goldText: '#D4AF37',
  onGold: '#000000',
  text: '#FFFFFF',
  muted: '#A0A0A0',
  danger: '#FF7A70',
  scrim: 'rgba(0,0,0,0.78)',
};
export type Theme = typeof dark;

const light: Theme = {
  mode: 'light', bg: '#FFFFFF', surface: '#F4F2EC', raised: '#E9E5DA', line: '#D9D4C6', gold: '#D4AF37', goldSoft: '#F5D77A', goldText: '#765A05',
  onGold: '#000000', text: '#0B0B0B', muted: '#5E5B54', danger: '#B3261E', scrim: 'rgba(0,0,0,0.6)',
};

export function useTheme(): Theme {
  const system = useColorScheme();
  const mode = usePrefs((s) => s.themeMode);
  const o = useConfig((s) => s.config.theme);
  const base = (mode === 'system' ? system : mode) === 'light' ? light : dark;
  if (base.mode === 'light') return { ...base, gold: o.gold ?? base.gold, goldSoft: o.goldSoft ?? base.goldSoft };
  return { ...base, gold: o.gold ?? base.gold, goldText: o.gold ?? base.goldText, goldSoft: o.goldSoft ?? base.goldSoft, bg: o.background ?? base.bg, surface: o.surface ?? base.surface };
}

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 36 } as const;
export const radius = { s: 10, m: 16, pill: 999 } as const;
/** Content never grows wider than this on tablets. */
export const MAX_WIDTH = 560;

export const font = {
  body: 'Barlow_400Regular',
  medium: 'Barlow_500Medium',
  bold: 'Barlow_600SemiBold',
  display: 'BarlowCondensed_700Bold',
} as const;
