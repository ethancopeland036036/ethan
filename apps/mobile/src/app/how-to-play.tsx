import { View } from 'react-native';
import { Screen, Text } from '@/ui/kit';
import { font, space, useTheme } from '@/ui/theme';

const STEPS = [
  ['Everyone gets a person', 'Open the app on your own phone and tap Reveal My Person.'],
  ['Phone to your forehead', 'Screen facing out. Everybody can see who you are except you.'],
  ['Ask away', 'Am I alive? Am I an athlete? Have I been in a movie? Go around the room, or just talk over each other.'],
  ['Say it when you know it', 'Guess out loud. If you are right, tap to hide the card, then tap I got it.'],
] as const;

export default function HowToPlay() {
  const t = useTheme();
  return (
    <Screen title="How to play">
      {STEPS.map(([title, body], i) => (
        <View key={title} style={{ flexDirection: 'row', gap: space.l }}>
          <Text accessible={false} color={t.goldText} style={{ fontFamily: font.display, fontSize: 52, lineHeight: 54, width: 34 }}>{i + 1}</Text>
          <View style={{ flex: 1 }}><Text v="heading">{title}</Text><Text color={t.muted}>{body}</Text></View>
        </View>
      ))}
      <View style={{ gap: space.m }}>
        <View><Text v="heading">Quick Play or a room?</Text><Text color={t.muted}>Quick Play works offline, each phone on its own. A room connects everyone, keeps score, and makes sure no two people are the same.</Text></View>
      </View>
    </Screen>
  );
}
