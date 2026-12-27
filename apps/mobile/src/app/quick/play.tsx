import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { reportCard } from '@/features/room/RoomPlayers';
import { hasBackend } from '@/config/owner';
import { useIdentities } from '@/features/identities/store';
import { adBreak, setRoundActive } from '@/features/ads/manager';
import { IdentityDisplay } from '@/features/display/IdentityDisplay';
import { useQuickPlay } from '@/features/quickplay/store';
import { Confetti } from '@/ui/Confetti';
import { success } from '@/ui/haptics';
import { Button, Card, IconButton, Screen, Text } from '@/ui/kit';
import { space } from '@/ui/theme';

export default function QuickPlayScreen() {
  const q = useQuickPlay();
  const categories = useIdentities((s) => s.categories);
  const [showing, setShowing] = useState(false);
  const [done, setDone] = useState(false);
  const { current: c, guessed } = q;
  const inRound = c !== null && !done;
  // No ads from the moment a person is waiting until the player finishes.
  useEffect(() => { setRoundActive(inRound); return () => setRoundActive(false); }, [inRound]);
  // A reload lands here with nothing in progress.
  useEffect(() => { if (!useQuickPlay.getState().active) router.replace('/quick'); }, []);

  const finish = () => { setRoundActive(false); setDone(true); void adBreak('game_over'); };
  const close = () => { q.finish(); if (router.canGoBack()) router.back(); else router.replace('/quick'); };

  if (done) {
    return (
      <Screen title={guessed.length === 1 ? '1 guessed' : `${guessed.length} guessed`} onBack={close} footer={<Button label="Done" kind="primary" onPress={close} />}>
        {q.skipped ? <Text v="small">{q.skipped} skipped</Text> : null}
        <View style={{ gap: space.s }}>{guessed.map((n, i) => <Text key={i} v="strong">{n}</Text>)}</View>
      </Screen>
    );
  }

  const hints = c ? [c.source === 'deck' ? 'From a custom deck' : categories.filter((k) => c.cats.includes(k.id)).map((k) => k.label).join(', '), c.hint, `Initials: ${c.name.split(/\s+/).map((w) => w[0]?.toUpperCase()).join(' ')}`].filter(Boolean) : [];
  const last = guessed[guessed.length - 1];

  return (
    <View style={{ flex: 1 }}>
      <Screen covered={showing} onBack={guessed.length || q.skipped ? null : close} right={<View style={{ flexDirection: 'row', alignItems: 'center' }}><IconButton icon="edit" label="Card appearance" onPress={() => router.push('/display')} /><Button label="Finish" kind="plain" onPress={finish} /></View>}>
        {c ? (
          <View style={{ flex: 1, justifyContent: 'center', gap: space.m }}>
            {!q.revealed ? (
              <>
                <Text v="title" center style={{ marginBottom: space.m }}>Your person is ready</Text>
                <Button testID="reveal" label="Reveal My Person" kind="primary" big onPress={() => setShowing(true)} />
                <Button label="Skip" kind="plain" onPress={q.skip} />
              </>
            ) : (
              <>
                <Text v="title" center style={{ marginBottom: space.m }}>Who are you?</Text>
                {hints.slice(0, q.hints).map((h) => <Card key={h}><Text>{h}</Text></Card>)}
                <Button testID="correct" label="I got it" kind="primary" big onPress={() => { success(); q.correct(); }} />
                <Button testID="show-again" label="Show again" onPress={() => setShowing(true)} />
                {q.hints < hints.length ? <Button label={q.hints ? 'Another hint' : 'Give me a hint'} onPress={q.hint} /> : null}
                <Button label="Skip" kind="plain" onPress={q.skip} />
              </>
            )}
            {guessed.length ? <Text v="small" center>{guessed.length} guessed</Text> : null}
          </View>
        ) : (
          <View style={{ flex: 1, justifyContent: 'center', gap: space.m }}>
            <Text v="small" center>You were</Text>
            <Text v="title" center testID="was" style={{ marginBottom: space.m }}>{last}</Text>
            <Button testID="next-person" label="Next person" kind="primary" big onPress={() => { q.next(); }} />
            {hasBackend ? <Button label="Report this card" kind="quiet" onPress={() => reportCard(last!)} /> : null}
          </View>
        )}
      </Screen>
      {!c && last ? <Confetti key={guessed.length} /> : null}
      {showing && c ? <IdentityDisplay load={async () => ({ name: c.name, image: c.image })} errorText={() => ''} onShown={q.markRevealed} onHide={() => setShowing(false)} /> : null}
    </View>
  );
}
