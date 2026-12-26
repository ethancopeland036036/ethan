import { router } from 'expo-router';
import { View } from 'react-native';
import { useFeature } from '@/features/premium/store';
import { useConfig } from '@/features/remote/store';
import { useStats } from '@/features/stats/store';
import { Button, confirm, Empty, Row, Screen, Section, Text } from '@/ui/kit';
import { font, space, useTheme } from '@/ui/theme';

function Stat({ label, value }: { label: string; value: number | string }) {
  const t = useTheme();
  return <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: t.line, paddingVertical: space.s }}><Text>{label}</Text><Text style={{ fontFamily: font.display, fontSize: 34, lineHeight: 38 }}>{value}</Text></View>;
}

export default function Stats() {
  const s = useStats((x) => x.stats);
  const more = useFeature('advancedStats');
  const premium = useConfig((c) => c.config.features.premium);
  if (s.gamesPlayed === 0) return <Screen title="Your stats"><Empty title="Nothing here yet" detail="Play a game and your numbers show up here. They stay on this phone."><Button label="Quick Play" kind="primary" onPress={() => router.replace('/quick')} /></Empty></Screen>;
  return (
    <Screen title="Your stats">
      <View><Stat label="Games played" value={s.gamesPlayed} /><Stat label="People guessed" value={s.guessed} /><Stat label="Games won" value={s.wins} /></View>
      {more ? (
        <Section title="In detail"><View>
          <Stat label="First to guess" value={s.firstGuesses} /><Stat label="Success rate" value={s.roundsPlayed ? `${Math.round((s.guessed / s.roundsPlayed) * 100)}%` : '0%'} /><Stat label="Best streak" value={s.bestStreak} />
          <Stat label="Easy" value={s.byDifficulty.easy} /><Stat label="Medium" value={s.byDifficulty.medium} /><Stat label="Hard" value={s.byDifficulty.hard} /><Stat label="Skipped" value={s.skipped} />
        </View></Section>
      ) : premium ? <Row icon="crown" title="More detail with Premium" detail="Streaks, success rate and difficulty" onPress={() => router.push('/premium')} /> : null}
      <Button label="Reset stats" kind="plain" onPress={async () => { if (await confirm({ title: 'Reset your stats?', yes: 'Reset', danger: true })) useStats.getState().reset(); }} />
    </Screen>
  );
}
