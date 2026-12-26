import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';
import { OWNER } from '@/config/owner';
import { showAdPrivacyOptions } from '@/features/ads/network';
import { usePrefs } from '@/features/prefs/store';
import { usePremiumStore } from '@/features/premium/store';
import { deleteMyData } from '@/features/privacy/reset';
import { useConfig } from '@/features/remote/store';
import { Chip, Chips, confirm, Row, Screen, Section, Text, toast } from '@/ui/kit';
import { space } from '@/ui/theme';

export default function Settings() {
  const mode = usePrefs((s) => s.themeMode);
  const { ads, features } = useConfig((s) => s.config);
  const wipe = async () => {
    if (!(await confirm({ title: 'Delete my data?', message: 'Removes your decks, stats and settings from this phone, and your guest session, rooms and shared decks from our servers. This cannot be undone. Purchases are kept.', yes: 'Delete everything', danger: true }))) return;
    try { await deleteMyData(); toast('Your data was deleted'); router.dismissTo('/'); } catch { toast('Could not reach the server, so nothing was deleted. Try again when you are online.'); }
  };
  const restore = async () => {
    const r = await usePremiumStore.getState().restore();
    toast(r === 'restored' ? 'Premium restored' : r === 'none' ? 'No purchase found for this store account' : 'Could not reach the store. Try again.');
  };
  return (
    <Screen title="Settings">
      <Section title="Look">
        <Chips>{(['dark', 'light', 'system'] as const).map((m) => <Chip key={m} role="radio" label={m === 'dark' ? 'Dark' : m === 'light' ? 'Light' : 'Match phone'} on={mode === m} onPress={() => usePrefs.getState().set({ themeMode: m })} />)}</Chips>
        <Row title="Card appearance" detail="Color, lettering, countdown, brightness" onPress={() => router.push('/display')} />
      </Section>
      {features.premium ? <Section title="Purchases"><Row title="Premium" onPress={() => router.push('/premium')} /><Row title="Restore purchases" onPress={restore} /></Section> : null}
      <Section title="Privacy">
        {ads.enabled ? <Row title="Ad choices" onPress={async () => { if (!(await showAdPrivacyOptions())) toast('Ads here are never personalized, so there is nothing to change.'); }} /> : null}
        <Row testID="delete-data" title="Delete my data" onPress={wipe} />
        <Row title="Privacy Policy" onPress={() => router.push('/legal/privacy')} />
      </Section>
      <Section title="About">
        <Row title="How to play" onPress={() => router.push('/how-to-play')} />
        <Row title="Help and contact" onPress={() => (OWNER.webBase ? void WebBrowser.openBrowserAsync(`${OWNER.webBase}/support`) : router.push('/legal/support'))} />
        <Row title="Terms of Use" onPress={() => router.push('/legal/terms')} />
        <Row title="Content rules" onPress={() => router.push('/legal/acceptable-use')} />
      </Section>
      <View style={{ marginTop: space.s }}><Text v="small" center>Version {Constants.expoConfig?.version}</Text></View>
    </Screen>
  );
}
