import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { usePrefs } from '@/features/prefs/store';

const on = () => Platform.OS !== 'web' && usePrefs.getState().display.haptics;
export const tick = () => { if (on()) void Haptics.selectionAsync().catch(() => {}); };
export const thud = () => { if (on()) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}); };
export const success = () => { if (on()) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };
