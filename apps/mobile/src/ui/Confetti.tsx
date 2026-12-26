import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useTheme } from './theme';

const COUNT = 36;
function Piece({ t, w, h, i, color }: { t: SharedValue<number>; w: number; h: number; i: number; color: string }) {
  const r = (n: number) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
  const x0 = r(1) * w, drift = (r(2) - 0.5) * 120, delay = r(3) * 0.35, spin = (r(4) - 0.5) * 1400, size = 6 + r(5) * 6;
  const style = useAnimatedStyle(() => {
    const p = Math.min(Math.max((t.value - delay) / (1 - delay), 0), 1);
    return { opacity: p <= 0 || p >= 1 ? 0 : 1 - p * p, transform: [{ translateX: x0 + drift * p }, { translateY: -20 + h * 0.8 * p }, { rotate: `${spin * p}deg` }] };
  });
  return <Animated.View style={[{ position: 'absolute', width: size, height: size * 0.45, backgroundColor: color, borderRadius: 1 }, style]} />;
}

/** One short fall of gold paper when somebody gets it right. Off when the phone reduces motion. */
export function Confetti() {
  const { width, height } = useWindowDimensions();
  const theme = useTheme();
  const still = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => { t.value = withTiming(1, { duration: 2200, easing: Easing.out(Easing.quad) }); }, [t]);
  const colors = useMemo(() => [theme.gold, theme.goldSoft, theme.gold, theme.text], [theme]);
  if (still) return null;
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>{Array.from({ length: COUNT }, (_, i) => <Piece key={i} t={t} w={width} h={height} i={i} color={colors[i % 4]!} />)}</View>;
}
