import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { combineDecks, createDeck, DECK_LIMITS, decksToBackup } from '@tpg/core';
import { exportFile } from '@/features/decks/files';
import { useDecks } from '@/features/decks/store';
import { newId } from '@/lib/random';
import { Button, Chip, Chips, Dialog, Empty, Field, IconButton, Row, Screen, Text, toast } from '@/ui/kit';
import { space } from '@/ui/theme';

export default function Decks() {
  const decks = useDecks((s) => s.decks);
  const [naming, setNaming] = useState(false);
  const [combining, setCombining] = useState(false);
  const [menu, setMenu] = useState(false);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  const create = () => {
    const d = createDeck(name, newId, Date.now());
    useDecks.getState().save(d);
    setNaming(false); setName('');
    router.push(`/decks/${d.id}`);
  };
  const combine = () => {
    const r = combineDecks(decks.filter((d) => picked.includes(d.id)), name, newId, Date.now());
    useDecks.getState().save(r.deck);
    setCombining(false); setPicked([]); setName('');
    if (r.overLimit) toast(`A deck holds ${DECK_LIMITS.cards} people. ${r.overLimit} were left out.`);
    router.push(`/decks/${r.deck.id}`);
  };
  const backup = async () => {
    setMenu(false);
    try { await exportFile('podcast-game-decks.json', decksToBackup(decks), 'application/json'); } catch { toast('Could not save the file. Try again.'); }
  };

  return (
    <Screen title="Custom Decks" right={decks.length ? <IconButton icon="more" label="Deck options" onPress={() => setMenu(true)} /> : undefined}
      footer={decks.length ? <Button testID="new-deck" label="New deck" icon="plus" kind="primary" onPress={() => setNaming(true)} /> : undefined}>
      {decks.length === 0 ? (
        <Empty title="Put your own people in the game" detail="Family, friends, coworkers, anyone. Decks stay on this phone unless you share them.">
          <Button testID="new-deck" label="New deck" icon="plus" kind="primary" onPress={() => setNaming(true)} />
          <Button label="Import a deck" onPress={() => router.push('/decks/import')} />
        </Empty>
      ) : (
        <View style={{ gap: space.s }}>
          {decks.map((d) => <Row key={d.id} title={d.name} detail={`${d.cards.length} ${d.cards.length === 1 ? 'person' : 'people'}${d.shareCode ? ' · Shared' : ''}`} onPress={() => router.push(`/decks/${d.id}`)} />)}
        </View>
      )}
      <Dialog visible={naming} title="New deck" onClose={() => setNaming(false)}>
        <Field testID="deck-name" label="Deck name" value={name} onChangeText={setName} maxLength={DECK_LIMITS.nameLength} autoFocus onSubmitEditing={() => { if (name.trim()) create(); }} />
        <Button testID="create-deck" label="Create" kind="primary" disabled={!name.trim()} onPress={create} />
        <Button label="Cancel" kind="plain" onPress={() => setNaming(false)} />
      </Dialog>
      <Dialog visible={menu} title="Deck options" onClose={() => setMenu(false)}>
        <Button label="Import a deck" onPress={() => { setMenu(false); router.push('/decks/import'); }} />
        {decks.length > 1 ? <Button label="Combine decks" onPress={() => { setMenu(false); setCombining(true); }} /> : null}
        <Button label="Back up all decks" onPress={backup} />
        <Button label="Close" kind="plain" onPress={() => setMenu(false)} />
      </Dialog>
      <Dialog visible={combining} title="Combine decks" onClose={() => setCombining(false)}>
        <Text v="small">The originals stay as they are.</Text>
        <Chips>{decks.map((d) => <Chip key={d.id} label={d.name} on={picked.includes(d.id)} onPress={() => setPicked(picked.includes(d.id) ? picked.filter((x) => x !== d.id) : [...picked, d.id])} />)}</Chips>
        <Field label="Name for the new deck" value={name} onChangeText={setName} maxLength={DECK_LIMITS.nameLength} />
        <Button label="Combine" kind="primary" disabled={picked.length < 2 || !name.trim()} onPress={combine} />
        <Button label="Cancel" kind="plain" onPress={() => setCombining(false)} />
      </Dialog>
    </Screen>
  );
}
