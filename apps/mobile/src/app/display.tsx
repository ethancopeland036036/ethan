import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import { fitText } from '@tpg/core';
import { adBreak } from '@/features/ads/manager';
import { DISPLAY_FONTS, DISPLAY_STYLES, lineBox } from '@/features/display/styles';
import { useIdentities } from '@/features/identities/store';
import { usePrefs, type DisplayFont } from '@/features/prefs/store';
import { useFeature } from '@/features/premium/store';
import { useConfig } from '@/features/remote/store';
import { OWNER } from '@/config/owner';
import { Button, Chip, Chips, Dialog, Screen, Section, Stepper, Toggle } from '@/ui/kit';
import { Icon } from '@/ui/Icon';
import { tick } from '@/ui/haptics';
import { radius, space, useTheme } from '@/ui/theme';

export default function DisplaySettings() {
  const t = useTheme();
  const d = usePrefs((s) => s.display);
  const set = usePrefs((s) => s.setDisplay);
  const open = useFeature('themes');
  const { ads, features } = useConfig((s) => s.config);
  const hasPhotos = useIdentities((s) => s.identities.some((i) => i.image));
  const [ask, setAsk] = useState(false);
  const style = DISPLAY_STYLES.find((s) => s.id === d.styleId && (!s.premium || open)) ?? DISPLAY_STYLES[0]!;
  const [w, setW] = useState(0);
  const fit = useMemo(() => fitText('Your Name Here', { width: Math.max(w - 32, 10) * d.scale, height: 140 * d.scale, widths: DISPLAY_FONTS[d.font].widths }), [w, d.scale, d.font]);
  const canEarn = ads.enabled && ads.placements.rewarded.enabled;
  const earn = async () => {
    setAsk(false);
    if ((await adBreak('rewarded')).completed) usePrefs.getState().set({ rewardUntil: Date.now() + OWNER.rewardHours * 3_600_000 });
  };
  const radio = <T extends string | number>(items: [T, string][], value: T, on: (v: T) => void) => <Chips>{items.map(([v, l]) => <Chip key={String(v)} role="radio" label={l} on={value === v} onPress={() => on(v)} />)}</Chips>;

  return (
    <Screen title="Card appearance">
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: 180, borderRadius: radius.m, backgroundColor: style.bg, borderWidth: 1, borderColor: t.line, justifyContent: 'center', overflow: 'hidden' }}>
        {w > 0 ? fit.lines.map((l) => <RNText key={l} allowFontScaling={false} style={{ color: style.fg, textAlign: 'center', fontFamily: DISPLAY_FONTS[d.font].family, fontSize: fit.fontSize, ...lineBox(fit.fontSize) }}>{l}</RNText>) : null}
      </View>
      <Section title="Color">
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.m }}>
          {DISPLAY_STYLES.map((s) => {
            const locked = !!s.premium && !open;
            return (
              <Pressable key={s.id} accessibilityRole="radio" aria-checked={style.id === s.id} accessibilityState={{ checked: style.id === s.id }} accessibilityLabel={locked ? `${s.label}, Premium` : s.label}
                onPress={() => { tick(); if (locked) setAsk(true); else set({ styleId: s.id }); }}
                style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: s.bg, borderWidth: style.id === s.id ? 3 : 1, borderColor: style.id === s.id ? t.gold : t.line, alignItems: 'center', justifyContent: 'center' }}>
                {locked ? <Icon name="crown" size={18} color={s.fg} /> : <RNText style={{ color: s.fg, fontFamily: DISPLAY_FONTS.condensed.family, fontSize: 22 }}>Aa</RNText>}
              </Pressable>
            );
          })}
        </View>
      </Section>
      <Section title="Lettering">
        {radio(Object.entries(DISPLAY_FONTS).map(([k, f]) => [k as DisplayFont, f.label]), d.font, (font) => set({ font }))}
        <Stepper label="Text size" value={Math.round(d.scale * 100)} text={`${Math.round(d.scale * 100)}%`} min={50} max={100} step={10} onChange={(n) => set({ scale: n / 100 })} />
      </Section>
      {hasPhotos ? <Section title="Show">{radio([['text', 'Name only'], ['photo', 'Name and photo']], d.mode, (mode) => set({ mode }))}</Section> : null}
      <Section title="Hold your phone">{radio([['auto', 'Either way'], ['landscape', 'Sideways'], ['portrait', 'Upright']], d.orientation, (orientation) => set({ orientation }))}</Section>
      <Section title="Countdown">{radio([[0, 'Off'], [3, '3 seconds'], [5, '5 seconds']], d.countdown, (countdown) => set({ countdown }))}</Section>
      <Section title="Hide with">{radio([['tap', 'Tap'], ['double', 'Double tap'], ['hold', 'Press and hold']], d.hideOn, (hideOn) => set({ hideOn }))}</Section>
      <View>
        <Toggle label="Full brightness while showing" value={d.maxBrightness} onChange={(maxBrightness) => set({ maxBrightness })} />
        <Toggle label="Vibration" value={d.haptics} onChange={(haptics) => set({ haptics })} />
      </View>
      <Dialog visible={ask} title="Premium color" message={canEarn ? 'Get every color with Premium, or watch a short ad to use them all for a day.' : 'Every color is included with Premium.'} onClose={() => setAsk(false)}>
        {features.premium ? <Button label="See Premium" kind="primary" onPress={() => { setAsk(false); router.push('/premium'); }} /> : null}
        {canEarn ? <Button label="Watch an ad" onPress={earn} /> : null}
        <Button label="Not now" kind="plain" onPress={() => setAsk(false)} />
      </Dialog>
    </Screen>
  );
}
