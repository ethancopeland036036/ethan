import type { AdOutcome, PlacementId } from '@tpg/core';
/** No ad network outside iOS and Android. */
export const loadNetworkAd = async (_p: PlacementId): Promise<(() => Promise<AdOutcome>) | null> => null;
export const showAdPrivacyOptions = async (): Promise<boolean> => false;
