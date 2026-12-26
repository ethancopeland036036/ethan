import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { EMPTY_AD_HISTORY, evaluateAd, recordShown, runAd, type AdHistory, type AdOutcome, type Campaign, type PlacementId } from '@tpg/core';
import { newId, rng } from '@/lib/random';
import { publicRpc } from '@/lib/backend';
import { jsonStorage, PREFIX } from '@/lib/storage';
import { premiumNow } from '@/features/premium/store';
import { useConfig } from '@/features/remote/store';
import { loadNetworkAd } from './network';

export interface ShowingAd { campaign: Campaign; placement: PlacementId; eventId: string; close: (o: AdOutcome) => void }

interface AdStore {
  history: AdHistory;
  /** The announcement shown before a break: the player can start it or skip straight on. */
  announce: ((go: boolean) => void) | null;
  showing: ShowingAd | null;
  loading: boolean;
}
export const useAds = create<AdStore>()(
  persist((): AdStore => ({ history: EMPTY_AD_HISTORY, announce: null, showing: null, loading: false }), {
    name: `${PREFIX}ads`, storage: jsonStorage, partialize: (s) => ({ history: s.history }),
  }),
);

/** Set by the room and by Quick Play while anyone is playing. No ad can start while it is true. */
let roundActive = false;
export function setRoundActive(v: boolean): void {
  roundActive = v;
  if (v) {
    const { announce, showing } = useAds.getState();
    announce?.(false);
    showing?.close({ shown: true, completed: false }); // the game always wins over our own ads
  }
}

const day = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const context = () => ({ now: Date.now(), day: day(), premium: premiumNow(), online: true, roundActive });

export function trackAd(s: ShowingAd, kind: 'impression' | 'complete' | 'click'): void {
  void publicRpc('record_ad_event', { p_campaign: s.campaign.id, p_placement: s.placement, p_kind: kind, p_event: s.eventId }).catch(() => {});
}

/** Offers one ad opportunity and resolves when the game may continue. It never rejects and never hangs. */
export async function adBreak(p: PlacementId): Promise<AdOutcome> {
  const none = { shown: false, completed: false };
  const { config, campaigns } = useConfig.getState();
  if (useAds.getState().showing || useAds.getState().announce || useAds.getState().loading) return none;
  const v = evaluateAd(p, config.ads, useAds.getState().history, context());
  useAds.setState({ history: v.history });
  if (!v.allowed) return none;

  if (p === 'lobby_break') {
    const go = await new Promise<boolean>((r) => useAds.setState({ announce: r }));
    useAds.setState({ announce: null });
    if (!go) return none;
  }
  useAds.setState({ loading: true });
  const out = await runAd(p, campaigns, config.ads, rng, {
    loadNetworkAd,
    showCampaign: (campaign, placement) =>
      new Promise<AdOutcome>((resolve) => {
        const showing: ShowingAd = { campaign, placement, eventId: newId(), close: (o) => { if (useAds.getState().showing === showing) { useAds.setState({ showing: null }); resolve(o); } } };
        useAds.setState({ showing, loading: false });
      }),
  }, () => !roundActive);
  useAds.setState((s) => ({ loading: false, showing: null, history: out.shown ? recordShown(p, s.history, context()) : s.history }));
  return out;
}
