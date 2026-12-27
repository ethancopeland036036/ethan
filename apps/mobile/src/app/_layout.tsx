import { Barlow_400Regular } from '@expo-google-fonts/barlow/400Regular';
import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { Barlow_700Bold } from '@expo-google-fonts/barlow/700Bold';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { BarlowCondensed_800ExtraBold } from '@expo-google-fonts/barlow-condensed/800ExtraBold';
import { Bitter_800ExtraBold } from '@expo-google-fonts/bitter/800ExtraBold';
import { Nunito_900Black } from '@expo-google-fonts/nunito/900Black';
import { useFonts } from 'expo-font';
import { NavigationBar } from 'expo-navigation-bar';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AdHost } from '@/features/ads/AdHost';
import { useDecks } from '@/features/decks/store';
import { useIdentities } from '@/features/identities/store';
import { usePrefs } from '@/features/prefs/store';
import { usePremiumStore } from '@/features/premium/store';
import { useConfig } from '@/features/remote/store';
import { FeedbackHost } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync();

const refresh = () => {
  void useConfig.getState().refresh().then(() => useIdentities.getState().update());
  void usePremiumStore.getState().refresh();
};

/** Waits for saved settings, but never for the network, and never longer than two seconds. */
function useReady(): boolean {
  const [fonts, fontError] = useFonts({ Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold, Barlow_700Bold, BarlowCondensed_700Bold, BarlowCondensed_800ExtraBold, Bitter_800ExtraBold, Nunito_900Black });
  const [stored, setStored] = useState(false);
  useEffect(() => {
    const done = () => setStored(true);
    const t = setTimeout(done, 2000);
    const wait = [usePrefs, useDecks, useConfig, usePremiumStore].map((s) => new Promise<void>((r) => { if (s.persist.hasHydrated()) r(); else s.persist.onFinishHydration(() => r()); }));
    void Promise.all([...wait, useIdentities.getState().load()]).then(done).finally(() => clearTimeout(t));
    return () => clearTimeout(t);
  }, []);
  return (fonts || !!fontError) && stored;
}

export default function RootLayout() {
  const ready = useReady();
  const theme = useTheme();
  const still = useReducedMotion();
  useEffect(() => { void SystemUI.setBackgroundColorAsync(theme.bg).catch(() => {}); }, [theme.bg]);
  useEffect(() => {
    if (!ready) return;
    SplashScreen.hide();
    refresh();
    let last = Date.now();
    const s = AppState.addEventListener('change', (v) => { if (v === 'active' && Date.now() - last > 15 * 60_000) { last = Date.now(); refresh(); } });
    return () => s.remove();
  }, [ready]);
  if (!ready) return null;
  return (
    <SafeAreaProvider style={{ backgroundColor: theme.bg }}>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      <NavigationBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg }, animation: still ? 'none' : 'fade_from_bottom', animationDuration: 180 }}>
        <Stack.Screen name="quick/play" options={{ gestureEnabled: false }} />
        <Stack.Screen name="room/index" options={{ gestureEnabled: false }} />
      </Stack>
      <AdHost />
      <FeedbackHost />
    </SafeAreaProvider>
  );
}
