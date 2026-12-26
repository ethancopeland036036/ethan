import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { addCards, createDeck, DECK_CODE_LENGTH, deckFromUntrusted, decksFromBackup, isCode, parseInvite, parseNames, roomErrorText, type Deck } from '@tpg/core';
import { pickTextFile } from '@/features/decks/files';
import { useDecks } from '@/features/decks/store';
import { newId } from '@/lib/random';
import { rpc } from '@/lib/backend';
import { Button, Field, Screen, Section, Text, toast } from '@/ui/kit';
import { font, space, useTheme } from '@/ui/theme';

export default function ImportDeck() {
  const t = useTheme();
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState((params.code ?? '').toUpperCase());
  const [error, setError] = useState('');
  const [found, setFound] = useState<{ deck: Deck; code: string } | null>(null);

  const change = (v: string) => {
    setError(''); setFound(null);
    const link = parseInvite(v);
    setCode(link?.type === 'deck' ? link.code : v.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, DECK_CODE_LENGTH));
  };
  const find = async () => {
    setError('');
    try { setFound({ code, deck: deckFromUntrusted(await rpc('get_shared_deck', { p_code: code }), newId, Date.now()) }); } catch (e) { setError(roomErrorText((e as { code?: string }).code)); }
  };
  const keep = (decks: Deck[]) => {
    useDecks.getState().saveMany(decks);
    toast(decks.length === 1 ? 'Deck added' : `${decks.length} decks added`);
    router.replace(decks.length === 1 ? `/decks/${decks[0]!.id}` : '/decks');
  };
  const file = async () => {
    setError('');
    try {
      const text = await pickTextFile();
      if (text === null) return;
      if (text.trimStart().startsWith('{')) return keep(decksFromBackup(text, newId, Date.now()));
      const r = addCards(createDeck('Imported deck', newId, Date.now()), parseNames(text), 'medium', newId, Date.now());
      if (!r.added) throw new Error('EMPTY');
      keep([r.deck]);
    } catch { setError('Could not read that file. Use a .txt or .csv list, or a backup from this app.'); }
  };

  return (
    <Screen title="Import a deck">
      <Section title="From a friend">
        <Field label="Deck code" value={code} onChangeText={change} autoCapitalize="characters" autoCorrect={false} style={{ fontFamily: font.display, fontSize: 30, letterSpacing: 3, minHeight: 64 }} />
        {found ? (
          <View style={{ gap: space.m }}>
            <Text v="strong">{found.deck.name}, {found.deck.cards.length} people</Text>
            <Text v="small" numberOfLines={3}>{found.deck.cards.slice(0, 12).map((c) => c.name).join(', ')}</Text>
            <Button label="Add to my decks" kind="primary" onPress={() => keep([found.deck])} />
            <Button label="Report this deck" kind="plain" onPress={() => router.push({ pathname: '/report', params: { kind: 'deck', target: found.code, content: found.deck.name } })} />
          </View>
        ) : <Button label="Find deck" kind="primary" disabled={!isCode(code, DECK_CODE_LENGTH)} onPress={find} />}
      </Section>
      <Section title="From a file"><Button label="Choose a file" icon="file" onPress={file} /></Section>
      {error ? <Text color={t.danger} accessibilityLiveRegion="assertive">{error}</Text> : null}
    </Screen>
  );
}
