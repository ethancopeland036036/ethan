import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CONFIG, EMPTY_AD_HISTORY, evaluateAd, hasFeature, isPremium, NO_ENTITLEMENT, pickCampaign, recordShown, refreshEntitlement, restorePurchases, runAd, seededRng,
  type AdContext, type AdSources, type Billing, type Campaign, type Entitlement,
} from '../../packages/core/src';

const cfg = { ...DEFAULT_CONFIG.ads, enabled: true };
const ctx = (o: Partial<AdContext> = {}): AdContext => ({ now: 1e9, day: '2026-01-01', premium: false, online: true, roundActive: false, ...o });
const camp = (o: Partial<Campaign> = {}): Campaign => ({ id: 'c', sponsor: 'S', headline: '', kind: 'video', mediaUrl: '', clickUrl: null, seconds: 30, weight: 1, placements: ['lobby_break'], ...o });

describe('when ads may appear', () => {
  it('never during a round, whatever the settings say', () => {
    for (const p of ['lobby_break', 'game_over', 'rewarded'] as const) expect(evaluateAd(p, cfg, EMPTY_AD_HISTORY, ctx({ roundActive: true }))).toMatchObject({ allowed: false, reason: 'round' });
  });
  it('off by default, for Premium and offline', () => {
    expect(evaluateAd('lobby_break', DEFAULT_CONFIG.ads, EMPTY_AD_HISTORY, ctx()).reason).toBe('off');
    expect(evaluateAd('lobby_break', cfg, EMPTY_AD_HISTORY, ctx({ premium: true })).reason).toBe('premium');
    expect(evaluateAd('lobby_break', cfg, EMPTY_AD_HISTORY, ctx({ online: false })).reason).toBe('offline');
  });
  it('honours frequency, spacing and daily caps', () => {
    const a = evaluateAd('game_over', cfg, EMPTY_AD_HISTORY, ctx());
    expect(a.reason).toBe('frequency');
    expect(evaluateAd('game_over', cfg, a.history, ctx()).allowed).toBe(true);
    let h = recordShown('lobby_break', EMPTY_AD_HISTORY, ctx());
    expect(evaluateAd('lobby_break', cfg, h, ctx({ now: 1e9 + 60_000 })).reason).toBe('too_soon');
    for (let i = 0; i < 6; i++) h = recordShown('lobby_break', h, ctx());
    expect(evaluateAd('lobby_break', cfg, h, ctx({ now: 2e9 })).reason).toBe('cap');
    expect(evaluateAd('lobby_break', cfg, h, ctx({ now: 2e9, day: '2026-01-02' })).allowed).toBe(true);
  });
  it('picks sponsors that fit, by weight', () => {
    const short = { ...cfg, placements: { ...cfg.placements, lobby_break: { ...cfg.placements.lobby_break, maxSeconds: 15 } } };
    expect(pickCampaign([camp()], 'lobby_break', short, seededRng(1))).toBeNull();
    expect(pickCampaign([camp()], 'game_over', cfg, seededRng(1))).toBeNull();
    const rng = seededRng(2); let b = 0;
    for (let i = 0; i < 4000; i++) if (pickCampaign([camp({ id: 'a' }), camp({ id: 'b', weight: 3 })], 'lobby_break', cfg, rng)!.id === 'b') b++;
    expect(b / 4000).toBeCloseTo(0.75, 1);
  });
});

describe('ad failures never block the game', () => {
  const src = (o: Partial<AdSources> = {}): AdSources => ({ showCampaign: async () => ({ shown: true, completed: true }), loadNetworkAd: async () => null, ...o });
  const none = { shown: false, completed: false };
  it('continues with no fill, on an error, and on a load that never finishes', async () => {
    expect(await runAd('game_over', [], cfg, Math.random, src(), () => true)).toEqual(none);
    expect(await runAd('game_over', [], cfg, Math.random, src({ loadNetworkAd: async () => { throw new Error('sdk'); } }), () => true)).toEqual(none);
    expect(await runAd('game_over', [], cfg, Math.random, src({ loadNetworkAd: () => new Promise(() => {}) }), () => true, 20)).toEqual(none);
  });
  it('falls back to the network when a sponsor creative fails', async () => {
    const out = await runAd('lobby_break', [camp()], cfg, Math.random, src({ showCampaign: async () => none, loadNetworkAd: async () => async () => ({ shown: true, completed: false }) }), () => true);
    expect(out.shown).toBe(true);
  });
  it('drops a loaded ad if a round started meanwhile', async () => {
    const show = vi.fn();
    let allowed = true;
    await runAd('lobby_break', [], cfg, Math.random, src({ loadNetworkAd: async () => { allowed = false; return show; } }), () => allowed);
    expect(show).not.toHaveBeenCalled();
  });
});

describe('Premium', () => {
  const life: Entitlement = { active: true, productId: 'premium_lifetime', expiresAt: null, verifiedAt: 1 };
  const billing = (o: Partial<Billing> = {}): Billing => ({ available: true, products: async () => [], purchase: async () => ({ result: 'cancelled' }), restore: async () => life, refresh: async () => life, ...o });
  it('works offline once verified, and survives a failed refresh', async () => {
    expect(isPremium(life, 1e15)).toBe(true);
    expect(await refreshEntitlement(billing({ refresh: async () => { throw new Error('offline'); } }), life)).toBe(life);
  });
  it('is removed when the store says it is no longer active', async () => {
    expect(isPremium(await refreshEntitlement(billing({ refresh: async () => NO_ENTITLEMENT }), life), 1)).toBe(false);
  });
  it('lets subscriptions lapse', () => {
    const sub = { ...life, expiresAt: 1000 };
    expect(isPremium(sub, 999)).toBe(true);
    expect(isPremium(sub, 1000 + 4 * 86_400_000)).toBe(false);
  });
  it('restores, reports nothing to restore, and reports failure without losing access', async () => {
    expect((await restorePurchases(billing(), NO_ENTITLEMENT)).status).toBe('restored');
    expect((await restorePurchases(billing({ restore: async () => NO_ENTITLEMENT }), NO_ENTITLEMENT)).status).toBe('none');
    expect(await restorePurchases(billing({ restore: async () => { throw new Error(); } }), life)).toEqual({ status: 'failed', entitlement: life });
  });
  it('can open any feature to everyone from the dashboard', () => {
    expect(hasFeature('themes', DEFAULT_CONFIG, false)).toBe(false);
    expect(hasFeature('themes', { ...DEFAULT_CONFIG, premium: { ...DEFAULT_CONFIG.premium, themes: false } }, false)).toBe(true);
  });
});
