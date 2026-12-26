import { router } from 'expo-router';
import { Text } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** Shown before a player's words reach others: where a nickname is typed, and where a deck is shared. */
export function OnlineTerms({ sharing = false, onOpen }: { sharing?: boolean; onOpen?: () => void }) {
  const t = useTheme();
  const link = (label: string, doc: string) => <Text v="small" accessibilityRole="link" color={t.goldText} onPress={() => { onOpen?.(); router.push(`/legal/${doc}`); }}>{label}</Text>;
  return <Text v="small">{sharing ? 'Anyone with the code can see this deck. By sharing' : 'Others in the room see your nickname. By playing online'} you agree to the {link('Terms', 'terms')} and {link('Content rules', 'acceptable-use')}.</Text>;
}
