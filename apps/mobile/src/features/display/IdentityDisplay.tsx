import * as Brightness from 'expo-brightness';
import { Image } from 'expo-image';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { NavigationBar } from 'expo-navigation-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Platform, Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fitText } from '@tpg/core';
import { usePrefs, type DisplayPrefs } from '@/features/prefs/store';
import { useFeature } from '@/features/premium/store';
import { Button } from '@/ui/kit';
import { success, thud, tick } from '@/ui/haptics';
import { font } from '@/ui/theme';
import { DISPLAY_FONTS, DISPLAY_STYLES, lineBox } from './styles';

export interface Shown { name: string; image?: { url: string; credit: string } | null }
interface Props {
  /** Fetches the identity. Starts with the countdown so a slow connection is hidden behind it. */
  load: () => Promise<Shown>;
  errorText: (e: unknown) => string;
  onShown?: () => void;
  onHide: () => void;
}

const HIDE_HINT = { tap: 'Tap the screen to hide', double: 'Double-tap the screen to hide', hold: 'Press and hold to hide' } as const;

/**
 * The full-screen card. Nothing else is ever drawn over it: no buttons, ads or messages. The name
 * is not in the view tree until the countdown has finished.
 */
export function IdentityDisplay({ load, errorText, onShown, onHide }: Props) {
  useEffect(() => {
    const on = activateKeepAwakeAsync('identity').then(() => true, () => false);
    return () => { void on.then((ok) => (ok ? deactivateKeepAwake('identity') : undefined)).catch(() => {}); };
  }, []);
  const prefs = usePrefs((s) => s.display);
  const premiumStyles = useFeature('themes');
  const chosen = DISPLAY_STYLES.find((s) => s.id === prefs.styleId);
  const style = chosen && (!chosen.premium || premiumStyles) ? chosen : DISPLAY_STYLES[0]!;
  const [left, setLeft] = useState<number>(prefs.countdown);
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);

  const fns = useRef({ load, errorText, onShown, onHide });
  useEffect(() => { fns.current = { load, errorText, onShown, onHide }; });

  const fetchIt = useCallback(() => {
    setError(null);
    fns.current.load().then(setShown, (e) => setError(fns.current.errorText(e)));
  }, []);
  useEffect(fetchIt, [fetchIt]);

  useEffect(() => {
    if (left <= 0) return;
    tick();
    AccessibilityInfo.announceForAccessibility(String(left));
    const h = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(h);
  }, [left]);

  const visible = left <= 0 && shown !== null && !closing;
  useEffect(() => { if (visible) { success(); fns.current.onShown?.(); } }, [visible]);

  useScreen(prefs, visible);

  // Leaving the app hides the card, so it is never waiting on the screen when the phone is unlocked.
  useEffect(() => {
    const a = AppState.addEventListener('change', (s) => { if (s === 'background') fns.current.onHide(); });
    const b = Platform.OS === 'web' ? null : BackHandler.addEventListener('hardwareBackPress', () => { fns.current.onHide(); return true; });
    return () => { a.remove(); b?.remove(); };
  }, []);

  const lastTap = useRef(0);
  // The name goes at once, but the empty card stays for a moment so an extra tap lands on it and not
  // on a button underneath, such as Skip.
  const hide = () => { thud(); setClosing(true); };
  useEffect(() => {
    if (!closing) return;
    const h = setTimeout(() => fns.current.onHide(), 300);
    return () => clearTimeout(h);
  }, [closing]);
  const onPress = () => {
    if (!visible) return;
    if (prefs.hideOn === 'tap') hide();
    else if (prefs.hideOn === 'double') { const now = Date.now(); if (now - lastTap.current < 400) hide(); lastTap.current = now; }
  };

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: style.bg, zIndex: 10 }]} accessibilityViewIsModal>
      <StatusBar hidden />
      <NavigationBar hidden />
      {error && left <= 0 && !shown ? (
        <SafeAreaView style={styles.center}>
          <RNText style={[styles.note, { color: style.fg }]}>{error}</RNText>
          <Button label="Try again" kind="primary" onPress={fetchIt} />
          <Button label="Close" onPress={onHide} />
        </SafeAreaView>
      ) : (
        <Pressable testID="identity" style={{ flex: 1 }} onPress={onPress} onLongPress={() => { if (visible && prefs.hideOn === 'hold') hide(); }} delayLongPress={500}
          accessibilityRole="button" onAccessibilityTap={() => { if (visible) hide(); }}
          // A screen reader must not say the name: the player holding the phone would hear it.
          accessibilityLabel={visible ? 'Your person is showing. Activate to hide.' : 'Get ready'}>
          {visible ? <Face shown={shown} prefs={prefs} color={style.fg} /> : closing ? null : (
            <SafeAreaView style={styles.center}>
              {left > 0 ? (
                <>
                  <RNText style={[styles.count, { color: style.fg }]} maxFontSizeMultiplier={1}>{left}</RNText>
                  <RNText style={[styles.note, { color: style.fg }]}>Phone to your forehead</RNText>
                  <RNText style={[styles.hint, { color: style.fg }]}>{HIDE_HINT[prefs.hideOn]}</RNText>
                </>
              ) : <RNText style={[styles.note, { color: style.fg }]}>Almost there…</RNText>}
            </SafeAreaView>
          )}
        </Pressable>
      )}
    </View>
  );
}

function Face({ shown, prefs, color }: { shown: Shown; prefs: DisplayPrefs; color: string }) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [broken, setBroken] = useState(false);
  const f = DISPLAY_FONTS[prefs.font];
  const photo = prefs.mode === 'photo' && shown.image && !broken ? shown.image : null;
  const wide = box.width > box.height;
  const area = photo ? (wide ? { width: box.width * 0.52, height: box.height } : { width: box.width, height: box.height * 0.42 }) : box;
  const fit = fitText(shown.name, { width: (area.width - 4) * prefs.scale, height: area.height * prefs.scale, widths: f.widths, lineHeight: 1.04 });
  return (
    <SafeAreaView style={{ flex: 1, padding: 14 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', alignItems: 'center', justifyContent: 'center' }} onLayout={(e) => setBox(e.nativeEvent.layout)}>
        {box.width > 0 ? (
          <>
            {photo ? (
              <View style={{ width: wide ? '46%' : '100%', height: wide ? '100%' : '55%' }}>
                <Image source={photo.url} style={{ flex: 1 }} contentFit="contain" onError={() => setBroken(true)} />
                <RNText style={{ color, opacity: 0.75, fontSize: 11, textAlign: 'center' }}>{photo.credit}</RNText>
              </View>
            ) : null}
            <View style={{ flex: photo ? 1 : undefined, justifyContent: 'center' }}>
              {fit.lines.map((l, i) => (
                <RNText key={i} testID="identity-line" allowFontScaling={false} numberOfLines={1} style={{ color, fontFamily: f.family, fontSize: fit.fontSize, ...lineBox(fit.fontSize), textAlign: 'center' }}>{l}</RNText>
              ))}
            </View>
          </>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

/** Brightness and rotation while the card is up, put back afterwards. */
function useScreen(prefs: DisplayPrefs, visible: boolean): void {
  useEffect(() => {
    if (Platform.OS === 'web' || prefs.orientation === 'auto') return;
    const L = ScreenOrientation.OrientationLock;
    void ScreenOrientation.lockAsync(prefs.orientation === 'landscape' ? L.LANDSCAPE : L.PORTRAIT_UP).catch(() => {});
    return () => { void ScreenOrientation.unlockAsync().catch(() => {}); };
  }, [prefs.orientation]);
  useEffect(() => {
    if (Platform.OS === 'web' || !prefs.maxBrightness || !visible) return;
    // This app's window only. The phone's own brightness setting is never changed.
    let before: number | null = null;
    let done = false;
    void Brightness.getBrightnessAsync().then((b) => { before = b; if (!done) return Brightness.setBrightnessAsync(1); }).catch(() => {});
    return () => {
      done = true;
      if (Platform.OS === 'android') void Brightness.restoreSystemBrightnessAsync().catch(() => {});
      else if (before !== null) void Brightness.setBrightnessAsync(before).catch(() => {});
    };
  }, [prefs.maxBrightness, visible]);
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  count: { fontFamily: font.display, fontSize: 220, lineHeight: 230 },
  note: { fontFamily: font.bold, fontSize: 24, textAlign: 'center' },
  hint: { fontFamily: font.medium, fontSize: 17, textAlign: 'center', opacity: 0.8 },
});
