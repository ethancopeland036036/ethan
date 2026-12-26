import { useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';
import docs from '@/config/legal.json';
import { Empty, Screen, Text } from '@/ui/kit';
import { space, useTheme } from '@/ui/theme';

type Block = { t: 'h' | 'p' | 'li'; s: string };
const DOCS = docs as unknown as Record<string, { title: string; blocks: Block[] }>;

/** Policies ship with the app, so they open offline. Built from /legal by `npm run site`. */
export default function LegalDoc() {
  const t = useTheme();
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const d = DOCS[doc];
  if (!d) return <Screen><Empty title="Not found" detail="That page does not exist." /></Screen>;
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/).map((part, i) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) return /^(https:|mailto:)/.test(link[2]!) ? <Text key={i} accessibilityRole="link" color={t.goldText} onPress={() => void Linking.openURL(link[2]!)}>{link[1]}</Text> : link[1];
    return part.startsWith('**') ? <Text key={i} v="strong">{part.slice(2, -2)}</Text> : part;
  });
  return (
    <Screen title={d.title}>
      <View style={{ gap: space.m }}>
        {d.blocks.map((b, i) => b.t === 'h' ? <Text key={i} v="heading" style={{ marginTop: space.m }}>{b.s}</Text> : <Text key={i} style={b.t === 'li' ? { paddingLeft: space.l } : undefined}>{b.t === 'li' ? '• ' : ''}{inline(b.s)}</Text>)}
      </View>
    </Screen>
  );
}
