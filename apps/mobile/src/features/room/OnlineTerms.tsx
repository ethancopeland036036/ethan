import { router } from 'expo-router';
import { Text } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** Shown where a nickname is typed: joining a room is the point where a player's words reach others. */
export function OnlineTerms() {
  const t = useTheme();
  const link = (label: string, doc: string) => <Text v="small" accessibilityRole="link" color={t.goldText} onPress={() => router.push(`/legal/${doc}`)}>{label}</Text>;
  return <Text v="small">Others in the room see your nickname. By playing online you agree to the {link('Terms', 'terms')} and {link('Content rules', 'acceptable-use')}.</Text>;
}
