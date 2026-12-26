import { Platform } from 'react-native';
import mobileAds, { AdEventType, AdsConsent, AdsConsentPrivacyOptionsRequirementStatus, InterstitialAd, MaxAdContentRating, RewardedAd, RewardedAdEventType, TestIds } from 'react-native-google-mobile-ads';
import type { AdOutcome, PlacementId } from '@tpg/core';
import { OWNER } from '@/config/owner';

/**
 * Google AdMob. Requests are non-personalized and rated for a general audience, and the app never
 * asks to track, so Apple's tracking prompt is not needed. Consent is gathered with Google's own
 * form where the law requires it, before the SDK starts.
 */
let ready: Promise<boolean> | null = null;
function prepare(): Promise<boolean> {
  ready ??= (async () => {
    const consent = await AdsConsent.gatherConsent().catch(() => AdsConsent.getConsentInfo());
    if (!consent.canRequestAds) { ready = null; return false; }
    await mobileAds().setRequestConfiguration({ maxAdContentRating: MaxAdContentRating.PG, tagForUnderAgeOfConsent: false, publisherPrivacyPersonalizationState: 'disabled' });
    await mobileAds().initialize();
    return true;
  })().catch(() => { ready = null; return false; });
  return ready;
}

/** Test ads in development. A release build without unit ids shows nothing rather than test ads. */
function unitId(p: PlacementId): string {
  const kind = p === 'rewarded' ? 'rewarded' : 'interstitial';
  if (__DEV__) return kind === 'rewarded' ? TestIds.REWARDED : TestIds.INTERSTITIAL;
  return OWNER.admob[Platform.OS === 'ios' ? 'ios' : 'android'][kind];
}

export async function loadNetworkAd(p: PlacementId): Promise<(() => Promise<AdOutcome>) | null> {
  const id = unitId(p);
  if (!id || !(await prepare())) return null;
  const opts = { requestNonPersonalizedAdsOnly: true };
  let earned = p !== 'rewarded';
  let ad: InterstitialAd | RewardedAd;
  let onClosed = () => {};
  const loaded = await new Promise<boolean>((resolve) => {
    if (p === 'rewarded') {
      const r = RewardedAd.createForAdRequest(id, opts);
      r.addAdEventListener(RewardedAdEventType.LOADED, () => resolve(true));
      r.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => { earned = true; });
      r.addAdEventListener(AdEventType.ERROR, () => resolve(false));
      r.addAdEventListener(AdEventType.CLOSED, () => onClosed());
      ad = r;
    } else {
      const i = InterstitialAd.createForAdRequest(id, opts);
      i.addAdEventListener(AdEventType.LOADED, () => resolve(true));
      i.addAdEventListener(AdEventType.ERROR, () => resolve(false));
      i.addAdEventListener(AdEventType.CLOSED, () => onClosed());
      ad = i;
    }
    ad.load();
  });
  if (!loaded) return null;

  return () =>
    new Promise<AdOutcome>((resolve) => {
      onClosed = () => resolve({ shown: true, completed: earned });
      ad.show().catch(() => resolve({ shown: false, completed: false }));
    });
}

/** Opens Google's privacy choices where the law requires them. False when there is nothing to choose. */
export async function showAdPrivacyOptions(): Promise<boolean> {
  try {
    const info = await AdsConsent.requestInfoUpdate();
    if (info.privacyOptionsRequirementStatus !== AdsConsentPrivacyOptionsRequirementStatus.REQUIRED) return false;
    await AdsConsent.showPrivacyOptionsForm();
    return true;
  } catch { return false; }
}
