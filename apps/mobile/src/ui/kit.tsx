import { router } from 'expo-router';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text as RNText, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { tick } from './haptics';
import { Icon, type IconName } from './Icon';
import { font, MAX_WIDTH, radius, space, useTheme } from './theme';

/** Controls use one step lighter inside a dialog, so they stand out from its panel. */
const InDialog = createContext(false);
const useFill = () => { const t = useTheme(); return useContext(InDialog) ? t.raised : t.surface; };

type Variant = 'title' | 'heading' | 'body' | 'strong' | 'small' | 'label';
const VARIANTS = {
  title: { fontFamily: font.display, fontSize: 40, lineHeight: 48 },
  heading: { fontFamily: font.display, fontSize: 25, lineHeight: 31 },
  body: { fontFamily: font.body, fontSize: 17, lineHeight: 24 },
  strong: { fontFamily: font.bold, fontSize: 17, lineHeight: 23 },
  small: { fontFamily: font.body, fontSize: 15, lineHeight: 21 },
  label: { fontFamily: font.medium, fontSize: 15, lineHeight: 20 },
} as const;

export function Text({ v = 'body', color, center, style, ...p }: TextProps & { v?: Variant; color?: string; center?: boolean }) {
  const t = useTheme();
  const muted = v === 'small' || v === 'label';
  const heading = v === 'title' || v === 'heading';
  return <RNText accessibilityRole={heading ? 'header' : undefined} maxFontSizeMultiplier={heading ? 1.4 : 2} {...p} style={[VARIANTS[v], { color: color ?? (muted ? t.muted : t.text) }, center && { textAlign: 'center' }, style]} />;
}

export function Screen({ title, children, footer, onBack, right, scroll = true, covered = false }: { title?: string; children: ReactNode; footer?: ReactNode; onBack?: (() => void) | null; right?: ReactNode; scroll?: boolean; covered?: boolean }) {
  const t = useTheme();
  const back = onBack === undefined ? () => (router.canGoBack() ? router.back() : router.dismissTo('/')) : onBack;
  const col: ViewStyle = { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space.l };
  return (
    // `covered`: the secret card is on top, so a screen reader must not reach what is behind it.
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {(back || right) && (
          <View style={[col, { flexDirection: 'row', justifyContent: 'space-between', minHeight: 48, alignItems: 'center' }]}>
            {back ? <IconButton icon="back" label="Back" onPress={back} style={{ marginLeft: -12 }} /> : <View />}
            {right}
          </View>
        )}
        {scroll ? (
          <ScrollView contentContainerStyle={[col, { paddingBottom: space.xxl, gap: space.xl, flexGrow: 1 }]} keyboardShouldPersistTaps="handled">
            {title ? <Text v="title">{title}</Text> : null}
            {children}
          </ScrollView>
        ) : (
          <View style={[col, { flex: 1 }]}>{title ? <Text v="title">{title}</Text> : null}{children}</View>
        )}
        {footer ? <View style={[col, { paddingVertical: space.m, gap: space.s }]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function IconButton({ icon, label, onPress, color, style }: { icon: IconName; label: string; onPress: () => void; color?: string; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={() => { tick(); onPress(); }}
      style={({ pressed }) => [{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 }, style]}>
      <Icon name={icon} color={color ?? t.text} />
    </Pressable>
  );
}

export function Button({ label, onPress, kind = 'secondary', icon, disabled, busy, big, testID }: {
  label: string; onPress: () => void | Promise<unknown>; kind?: 'primary' | 'secondary' | 'plain' | 'quiet' | 'danger'; icon?: IconName; disabled?: boolean; busy?: boolean; big?: boolean; testID?: string;
}) {
  const t = useTheme();
  const [working, setWorking] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const off = disabled || working || busy;
  const fg = kind === 'primary' ? t.onGold : kind === 'danger' ? t.danger : kind === 'plain' ? t.goldText : kind === 'quiet' ? t.muted : t.text;
  const fill = useFill();
  const press = () => {
    tick();
    const r = onPress();
    if (r instanceof Promise) { setWorking(true); void r.catch(() => {}).finally(() => { if (alive.current) setWorking(false); }); }
  };
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!off, busy: working || busy }} disabled={off} onPress={press}
      style={({ pressed }) => ({
        minHeight: big ? 72 : 52, paddingHorizontal: space.xl, paddingVertical: space.s, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: space.s,
        backgroundColor: kind === 'primary' ? (pressed ? t.goldSoft : t.gold) : kind === 'secondary' ? (pressed ? t.line : fill) : pressed ? fill : 'transparent',
        opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.985 : 1 }],
      })}>
      {working || busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} color={fg} /> : null}
      <RNText maxFontSizeMultiplier={1.5} style={{ color: fg, fontFamily: big ? font.display : font.bold, fontSize: big ? 28 : 17, textAlign: 'center', flexShrink: 1 }}>{label}</RNText>
    </Pressable>
  );
}

export function Chip({ label, on, onPress, role = 'checkbox', locked }: { label: string; on: boolean; onPress: () => void; role?: 'checkbox' | 'radio'; locked?: boolean }) {
  const t = useTheme();
  const fill = useFill();
  return (
    <Pressable accessibilityRole={role} aria-checked={on} accessibilityState={{ checked: on }} accessibilityLabel={locked ? `${label}, Premium` : label} onPress={() => { tick(); onPress(); }}
      style={({ pressed }) => ({
        minHeight: 44, paddingHorizontal: space.l, borderRadius: radius.pill, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: on ? t.gold : fill, opacity: pressed ? 0.7 : 1,
      })}>
      <RNText maxFontSizeMultiplier={1.6} style={{ fontFamily: on ? font.bold : font.medium, fontSize: 16, color: on ? t.onGold : t.text }}>{label}</RNText>
      {locked ? <Icon name="crown" size={15} color={on ? t.onGold : t.goldText} /> : null}
    </Pressable>
  );
}
export const Chips = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>{children}</View>;

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.m }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text v="heading">{title}</Text>{right}</View>
      {children}
    </View>
  );
}

export function Card({ children, style, accent }: { children: ReactNode; style?: StyleProp<ViewStyle>; accent?: boolean }) {
  const t = useTheme();
  return <View style={[{ backgroundColor: t.surface, borderRadius: radius.m, padding: space.l, gap: space.m }, accent && { borderWidth: 1.5, borderColor: t.gold }, style]}>{children}</View>;
}

export function Row({ title, detail, onPress, right, icon, testID }: { title: string; detail?: string; onPress?: () => void; right?: ReactNode; icon?: IconName; testID?: string }) {
  const t = useTheme();
  const body = (
    <>
      {icon ? <Icon name={icon} color={t.goldText} /> : null}
      <View style={{ flex: 1 }}><Text v="strong">{title}</Text>{detail ? <Text v="small">{detail}</Text> : null}</View>
      {right ?? (onPress ? <Icon name="next" color={t.muted} size={18} /> : null)}
    </>
  );
  const style: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 60, paddingHorizontal: space.l, paddingVertical: space.m, backgroundColor: t.surface, borderRadius: radius.m };
  if (!onPress) return <View testID={testID} style={style}>{body}</View>;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={detail ? `${title}, ${detail}` : title} onPress={() => { tick(); onPress(); }} style={({ pressed }) => [style, pressed && { backgroundColor: t.raised }]}>{body}</Pressable>;
}

export function Toggle({ label, help, value, onChange }: { label: string; help?: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="switch" aria-checked={value} accessibilityState={{ checked: value }} accessibilityLabel={label} accessibilityHint={help} onPress={() => { tick(); onChange(!value); }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 48 }}>
      <View style={{ flex: 1 }}><Text>{label}</Text>{help ? <Text v="small">{help}</Text> : null}</View>
      <View style={{ width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: value ? t.gold : t.line, alignItems: value ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: value ? t.onGold : t.muted }} />
      </View>
    </Pressable>
  );
}

export function Field({ label, style, ...p }: TextInputProps & { label: string }) {
  const t = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text v="label">{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={t.muted} selectionColor={t.gold} maxFontSizeMultiplier={1.6} {...p}
        onFocus={(e) => { setFocus(true); p.onFocus?.(e); }} onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
        style={[{ minHeight: 54, borderRadius: radius.s, backgroundColor: t.surface, borderWidth: 1.5, borderColor: focus ? t.gold : t.line, color: t.text, paddingHorizontal: space.l, paddingVertical: space.m, fontFamily: font.medium, fontSize: 19, outlineStyle: 'none' } as never, style]} />
    </View>
  );
}

export function Stepper({ label, value, text, onChange, min, max, step = 1 }: { label: string; value: number; text: string; onChange: (n: number) => void; min: number; max: number; step?: number }) {
  const t = useTheme();
  const go = (d: number) => { const n = Math.round((value + d) / step) * step; onChange(Math.min(max, Math.max(min, n))); };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderRadius: radius.pill, alignSelf: 'flex-start' }}
      accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => go(e.nativeEvent.actionName === 'increment' ? step : -step)}>
      <IconButton icon="minus" label={`Less: ${label}`} onPress={() => go(-step)} />
      <Text v="strong" center style={{ minWidth: 82 }}>{text}</Text>
      <IconButton icon="plus" label={`More: ${label}`} onPress={() => go(step)} />
    </View>
  );
}

/** Centered dialog. Used for confirmations and short menus. */
export function Dialog({ visible, title, message, children, onClose }: { visible: boolean; title: string; message?: string; children: ReactNode; onClose: () => void }) {
  const t = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Pressable onPress={onClose} accessible={false} style={{ flex: 1, backgroundColor: t.scrim, justifyContent: 'center', alignItems: 'center', padding: space.xl }}>
        <Pressable accessible={false} accessibilityViewIsModal style={{ backgroundColor: t.surface, borderRadius: 24, padding: space.xl, gap: space.m, width: '100%', maxWidth: 420, maxHeight: '92%' }}>
          <Text v="heading">{title}</Text>
          {message ? <Text color={t.muted}>{message}</Text> : null}
          <InDialog.Provider value>{children}</InDialog.Provider>
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface Ask { title: string; message?: string; yes: string; no?: string; danger?: boolean; resolve: (v: boolean) => void }
interface Feedback { ask: Ask | null; toast: { text: string; key: number } | null }
const useFeedback = create<Feedback>(() => ({ ask: null, toast: null }));

/** Promise-based confirmation, e.g. `if (await confirm({...}))`. */
export const confirm = (a: Omit<Ask, 'resolve'>) => new Promise<boolean>((resolve) => useFeedback.setState({ ask: { ...a, resolve } }));
export const toast = (text: string) => { useFeedback.setState({ toast: { text, key: Date.now() } }); AccessibilityInfo.announceForAccessibility(text); };

/** Mounted once at the root. */
export function FeedbackHost() {
  const t = useTheme();
  const { ask, toast: msg } = useFeedback();
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!msg) return;
    const show = Animated.timing(y, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web' });
    show.start();
    const h = setTimeout(() => Animated.timing(y, { toValue: 0, duration: 220, useNativeDriver: Platform.OS !== 'web' }).start(() => useFeedback.setState((s) => (s.toast === msg ? { toast: null } : s))), 3600);
    return () => { clearTimeout(h); };
  }, [msg, y]);
  const answer = (v: boolean) => { ask?.resolve(v); useFeedback.setState({ ask: null }); };
  return (
    <>
      {ask ? (
        <Dialog visible title={ask.title} message={ask.message} onClose={() => answer(false)}>
          <Button label={ask.yes} kind={ask.danger ? 'danger' : 'primary'} onPress={() => answer(true)} />
          <Button label={ask.no ?? 'Cancel'} kind="plain" onPress={() => answer(false)} />
        </Dialog>
      ) : null}
      {msg ? (
        <SafeAreaView pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' }}>
          <Animated.View accessibilityLiveRegion="polite" style={{ opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }], margin: space.l, backgroundColor: t.text, borderRadius: radius.m, paddingHorizontal: space.l, paddingVertical: space.m, maxWidth: 480 }}>
            <RNText style={{ color: t.bg, fontFamily: font.medium, fontSize: 16 }}>{msg.text}</RNText>
          </Animated.View>
        </SafeAreaView>
      ) : null}
    </>
  );
}

export function Empty({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return <View style={{ flex: 1, justifyContent: 'center', gap: space.m, paddingVertical: space.xxl }}><Text v="heading">{title}</Text><Text v="body" style={{ marginBottom: space.s }}>{detail}</Text>{children}</View>;
}
