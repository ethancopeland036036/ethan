import { hasBackend } from '@/config/owner';
import { backend, rpc } from '@/lib/backend';
import { clearDevice } from '@/lib/storage';
import { EMPTY_AD_HISTORY } from '@tpg/core';
import { useAds } from '@/features/ads/manager';
import { useDecks } from '@/features/decks/store';
import { usePrefs } from '@/features/prefs/store';
import { useQuickPlay } from '@/features/quickplay/store';
import { useRoom } from '@/features/room/store';
import { useStats } from '@/features/stats/store';

/**
 * Deletes the guest account and everything tied to it on the server, then everything on the phone.
 * The server goes first: if it cannot be reached this throws and nothing is deleted, so the player
 * is never told their data is gone when it is not. Purchases belong to the store account and stay.
 */
export async function deleteMyData(): Promise<void> {
  if (hasBackend) {
    const { data } = await backend().auth.getSession();
    if (data.session) {
      await rpc('delete_my_data');
      await backend().auth.signOut({ scope: 'local' });
    }
  }
  useRoom.setState({ room: null, last: null, mine: null });
  useDecks.setState({ decks: [] });
  useStats.getState().reset();
  useQuickPlay.setState({ used: [], guessed: [], skipped: 0, current: null, active: false });
  useAds.setState({ history: EMPTY_AD_HISTORY });
  usePrefs.setState(usePrefs.getInitialState(), true);
  await clearDevice();
}
