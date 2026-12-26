import type { AdsConfig, PlacementId } from './config';
import type { Rng } from './random';

/** A direct sponsor's ad, served from our own backend. */
export interface Campaign {
  id: string;
  sponsor: string;
  headline: string;
  kind: 'image' | 'video';
  mediaUrl: string;
  clickUrl: string | null;
  seconds: number;
  weight: number;
  placements: PlacementId[];
}

export interface AdHistory {
  /** yyyy-mm-dd in the device's time zone; counters reset when it changes. */
  day: string;
  shownToday: number;
  byPlacement: Partial<Record<PlacementId, number>>;
  opportunities: Partial<Record<PlacementId, number>>;
  lastShownAt: number;
}
export const EMPTY_AD_HISTORY: AdHistory = { day: '', shownToday: 0, byPlacement: {}, opportunities: {}, lastShownAt: 0 };

export interface AdContext {
  now: number;
  day: string;
  premium: boolean;
  online: boolean;
  /** True from the reveal countdown until the round's results. Ads are impossible while true. */
  roundActive: boolean;
}

export type AdBlock = 'off' | 'premium' | 'offline' | 'round' | 'cap' | 'too_soon' | 'frequency';

function today(h: AdHistory, day: string): AdHistory {
  return h.day === day ? h : { ...h, day, shownToday: 0, byPlacement: {} };
}

/** Decides whether an ad may be shown here, and returns history with the opportunity counted. */
export function evaluateAd(p: PlacementId, cfg: AdsConfig, h0: AdHistory, ctx: AdContext): { allowed: boolean; reason?: AdBlock; history: AdHistory } {
  const h = today(h0, ctx.day);
  const place = cfg.placements[p];
  const no = (reason: AdBlock, history = h) => ({ allowed: false, reason, history });
  if (ctx.roundActive) return no('round');
  if (!cfg.enabled || !place.enabled) return no('off');
  // Rewarded ads are something the player asks for, so Premium does not hide them.
  if (ctx.premium && p !== 'rewarded') return no('premium');
  if (!ctx.online) return no('offline');
  const seen = (h.opportunities[p] ?? 0) + 1;
  const counted: AdHistory = { ...h, opportunities: { ...h.opportunities, [p]: seen } };
  if (p !== 'rewarded' && seen % place.everyN !== 0) return no('frequency', counted);
  if (h.shownToday >= cfg.dailyCap || (h.byPlacement[p] ?? 0) >= place.dailyCap) return no('cap', counted);
  if (p !== 'rewarded' && ctx.now - h.lastShownAt < cfg.minSecondsBetween * 1000) return no('too_soon', counted);
  return { allowed: true, history: counted };
}

export function recordShown(p: PlacementId, h0: AdHistory, ctx: Pick<AdContext, 'now' | 'day'>): AdHistory {
  const h = today(h0, ctx.day);
  return { ...h, shownToday: h.shownToday + 1, byPlacement: { ...h.byPlacement, [p]: (h.byPlacement[p] ?? 0) + 1 }, lastShownAt: ctx.now };
}

/** Weighted random pick among campaigns that fit the placement. */
export function pickCampaign(list: readonly Campaign[], p: PlacementId, cfg: AdsConfig, rng: Rng): Campaign | null {
  const ok = list.filter((c) => c.placements.includes(p) && c.weight > 0 && (c.kind === 'image' || c.seconds <= cfg.placements[p].maxSeconds));
  const total = ok.reduce((s, c) => s + c.weight, 0);
  let r = rng() * total;
  for (const c of ok) if ((r -= c.weight) < 0) return c;
  return ok[ok.length - 1] ?? null;
}

export type AdOutcome = { shown: boolean; completed: boolean };
const NOT_SHOWN: AdOutcome = { shown: false, completed: false };

export interface AdSources {
  /** Resolves when the player has closed the ad. */
  showCampaign: (c: Campaign, p: PlacementId) => Promise<AdOutcome>;
  /** Loads, then shows. Must resolve {shown:false} when there is no fill. */
  loadNetworkAd: (p: PlacementId) => Promise<(() => Promise<AdOutcome>) | null>;
}

/**
 * Runs one ad opportunity. Always resolves: a missing, slow or broken ad never blocks the game.
 * `stillAllowed` is checked again after loading, because a round may have started meanwhile.
 */
export async function runAd(p: PlacementId, campaigns: readonly Campaign[], cfg: AdsConfig, rng: Rng, src: AdSources, stillAllowed: () => boolean, loadTimeoutMs = 4000): Promise<AdOutcome> {
  try {
    const c = pickCampaign(campaigns, p, cfg, rng);
    if (c) {
      const out = await src.showCampaign(c, p);
      if (out.shown) return out;
    }
    if (!cfg.networkEnabled || !stillAllowed()) return NOT_SHOWN;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((r) => { timer = setTimeout(() => r(null), loadTimeoutMs); });
    const show = await Promise.race([src.loadNetworkAd(p), timeout]).finally(() => clearTimeout(timer));
    if (!show || !stillAllowed()) return NOT_SHOWN;
    return await show();
  } catch {
    return NOT_SHOWN;
  }
}
