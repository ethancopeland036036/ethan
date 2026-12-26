import { DEFAULT_RULES, sanitizeRules, type Rules } from './rules';

/**
 * Settings the owner can change from the dashboard without an app release. This is data only:
 * unknown keys are ignored and every value is range-checked, so a bad edit cannot break the app.
 */
export type PlacementId = 'lobby_break' | 'game_over' | 'rewarded';
export const PLACEMENTS: readonly PlacementId[] = ['lobby_break', 'game_over', 'rewarded'];

export interface PlacementConfig {
  enabled: boolean;
  /** Show on every Nth opportunity. */
  everyN: number;
  /** Most ads of this placement per device per day. */
  dailyCap: number;
  /** Longest video allowed here. */
  maxSeconds: number;
}
export interface AdsConfig {
  enabled: boolean;
  minSecondsBetween: number;
  dailyCap: number;
  /** Seconds before the skip button works on our own sponsor ads. */
  skipAfterSeconds: number;
  /** Fall back to the ad network when no sponsor campaign is live. */
  networkEnabled: boolean;
  placements: Record<PlacementId, PlacementConfig>;
}
export interface Announcement { id: string; title: string; body: string }
export interface FeatureFlags { multiplayer: boolean; deckSharing: boolean; premium: boolean }
export type PremiumFeature = 'removeAds' | 'themes' | 'advancedStats' | 'morePresets' | 'deckTools';
export interface PublicConfig {
  minSupportedVersion: string;
  maxPlayers: number;
  defaultRules: Rules;
  features: FeatureFlags;
  /** true = needs Premium. false = open to everyone. */
  premium: Record<PremiumFeature, boolean>;
  freePresetLimit: number;
  theme: { gold?: string; goldSoft?: string; background?: string; surface?: string };
  hiddenCategoryIds: string[];
  announcement: Announcement | null;
  identityVersion: number;
  ads: AdsConfig;
}

export const DEFAULT_CONFIG: PublicConfig = {
  minSupportedVersion: '1.0.0',
  maxPlayers: 20,
  defaultRules: DEFAULT_RULES,
  features: { multiplayer: true, deckSharing: true, premium: true },
  premium: { removeAds: true, themes: true, advancedStats: true, morePresets: true, deckTools: true },
  freePresetLimit: 3,
  theme: {},
  hiddenCategoryIds: [],
  announcement: null,
  identityVersion: 1,
  ads: {
    enabled: false, minSecondsBetween: 180, dailyCap: 12, skipAfterSeconds: 5, networkEnabled: true,
    placements: {
      lobby_break: { enabled: true, everyN: 1, dailyCap: 6, maxSeconds: 30 },
      game_over: { enabled: true, everyN: 2, dailyCap: 6, maxSeconds: 30 },
      rewarded: { enabled: false, everyN: 1, dailyCap: 5, maxSeconds: 30 },
    },
  },
};

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const int = (v: unknown, d: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

export function sanitizeConfig(input: unknown): PublicConfig {
  const c = obj(input);
  const D = DEFAULT_CONFIG;
  const f = obj(c.features), p = obj(c.premium), a = obj(c.ads), pl = obj(a.placements), t = obj(c.theme), n = obj(c.announcement);
  const title = str(n.title, 80);
  return {
    minSupportedVersion: /^\d+\.\d+\.\d+$/.test(str(c.minSupportedVersion, 20)) ? str(c.minSupportedVersion, 20) : D.minSupportedVersion,
    maxPlayers: int(c.maxPlayers, D.maxPlayers, 2, 100),
    defaultRules: sanitizeRules(c.defaultRules),
    features: { multiplayer: bool(f.multiplayer, true), deckSharing: bool(f.deckSharing, true), premium: bool(f.premium, true) },
    premium: Object.fromEntries((Object.keys(D.premium) as PremiumFeature[]).map((k) => [k, bool(p[k], D.premium[k])])) as PublicConfig['premium'],
    freePresetLimit: int(c.freePresetLimit, D.freePresetLimit, 1, 100),
    theme: Object.fromEntries(['gold', 'goldSoft', 'background', 'surface'].filter((k) => isHex(t[k])).map((k) => [k, t[k]])),
    hiddenCategoryIds: Array.isArray(c.hiddenCategoryIds) ? c.hiddenCategoryIds.filter((x): x is string => typeof x === 'string').slice(0, 200) : [],
    announcement: title ? { id: str(n.id, 40) || title, title, body: str(n.body, 400) } : null,
    identityVersion: int(c.identityVersion, 1, 1, 1e9),
    ads: {
      enabled: bool(a.enabled, D.ads.enabled),
      networkEnabled: bool(a.networkEnabled, D.ads.networkEnabled),
      minSecondsBetween: int(a.minSecondsBetween, D.ads.minSecondsBetween, 30, 86400),
      dailyCap: int(a.dailyCap, D.ads.dailyCap, 0, 100),
      // Never configurable beyond what both stores accept for an interstitial.
      skipAfterSeconds: int(a.skipAfterSeconds, D.ads.skipAfterSeconds, 0, 5),
      placements: Object.fromEntries(PLACEMENTS.map((id) => {
        const x = obj(pl[id]), d = D.ads.placements[id];
        return [id, { enabled: bool(x.enabled, d.enabled), everyN: int(x.everyN, d.everyN, 1, 50), dailyCap: int(x.dailyCap, d.dailyCap, 0, 100), maxSeconds: int(x.maxSeconds, d.maxSeconds, 5, 30) }];
      })) as AdsConfig['placements'],
    },
  };
}

export function versionLess(a: string, b: string): boolean {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}
