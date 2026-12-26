import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, Share, View } from 'react-native';
import { addCards, buildLink, cleanText, DECK_LIMITS, deckToCsv, DIFFICULTIES, duplicateDeck, parseNames, removeCard, roomErrorText, updateCard, type DeckCard, type Difficulty } from '@tpg/core';
import { OWNER } from '@/config/owner';
import { exportFile, pickTextFile } from '@/features/decks/files';
import { useDecks } from '@/features/decks/store';
import { useFeature } from '@/features/premium/store';
import { useConfig } from '@/features/remote/store';
import { OnlineTerms } from '@/features/room/OnlineTerms';
import { newId } from '@/lib/random';
import { Button, Chip, Chips, confirm, Dialog, Empty, Field, IconButton, Screen, Text, toast } from '@/ui/kit';
import { radius, space, useTheme } from '@/ui/theme';

const LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const DiffPicker = ({ value, onChange }: { value: Difficulty; onChange: (d: Difficulty) => void }) => <Chips>{DIFFICULTIES.map((d) => <Chip key={d} role="radio" label={LABEL[d]} on={value === d} onPress={() => onChange(d)} />)}</Chips>;

export default function DeckScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const deck = useDecks((s) => s.decks.find((d) => d.id === id));
  const { save, saveMany, remove, share, unshare } = useDecks.getState();
  const sharing = useConfig((s) => s.config.features.deckSharing);
  const bulk = useFeature('deckTools');
  const [text, setText] = useState('');
  const [level, setLevel] = useState<Difficulty>('easy');
  const [edit, setEdit] = useState<DeckCard | null>(null);
  const [menu, setMenu] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const [shareError, setShareError] = useState('');

  if (!deck) return <Screen><Empty title="This deck is gone" detail="It may have been deleted."><Button label="Your decks" kind="primary" onPress={() => router.replace('/decks')} /></Empty></Screen>;

  const add = (input: string) => {
    const names = parseNames(input);
    if (!names.length) return;
    const r = addCards(deck, names, level, newId, Date.now());
    save(r.deck);
    setText('');
    const notes = [r.added !== 1 || r.duplicates ? `${r.added} added` : '', r.duplicates ? `${r.duplicates} already here` : '', r.overLimit ? `${r.overLimit} over the ${DECK_LIMITS.cards} limit` : ''].filter(Boolean);
    if (notes.length) toast(notes.join(', '));
  };
  const importFile = async () => {
    try { const s = await pickTextFile(); if (s !== null) add(s); } catch { toast('Could not read that file. Use a .txt or .csv file.'); }
  };
  const doShare = async () => {
    setShareError('');
    try {
      const code = await share(deck);
      const link = buildLink({ type: 'deck', code }, OWNER.webBase, OWNER.scheme);
      try { await Share.share({ message: `${deck.name}, a deck for ${OWNER.appName}. Deck code: ${code}\n${link}` }); } catch { toast(`Deck code: ${code}`); }
      setMenu(false);
    } catch (e) { setShareError(roomErrorText((e as { code?: string }).code)); }
  };
  const saveEdit = () => {
    if (!edit) return;
    try { save(updateCard(deck, edit.id, { name: edit.name, difficulty: edit.difficulty, hint: edit.hint ? cleanText(edit.hint, DECK_LIMITS.hintLength) : undefined }, Date.now())); setEdit(null); } catch (e) { toast((e as Error).message === 'DUPLICATE_NAME' ? 'That name is already in this deck.' : 'Enter a name.'); }
  };
  const del = async () => {
    setMenu(false);
    if (!(await confirm({ title: `Delete “${deck.name}”?`, message: `${deck.cards.length} people will be removed from this phone.`, yes: 'Delete', danger: true }))) return;
    if (deck.shareCode) void unshare(deck).catch(() => {}).finally(() => remove(deck.id)); else remove(deck.id);
    router.replace('/decks');
  };

  return (
    <Screen scroll={false} title={deck.name} right={<IconButton icon="more" label="Deck options" onPress={() => { setShareError(''); setMenu(true); }} />}>
      <FlatList data={deck.cards} keyExtractor={(c) => c.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.s, paddingVertical: space.l, paddingBottom: space.xxl }}
        ListHeaderComponent={
          <View style={{ gap: space.m, marginBottom: space.m }}>
            <Field testID="add-names" label="Add people, one per line" value={text} onChangeText={setText} multiline placeholder={'Grandma\nUncle Joe'} autoCapitalize="words" autoCorrect={false} style={{ minHeight: 88, textAlignVertical: 'top' }} />
            <DiffPicker value={level} onChange={setLevel} />
            <View style={{ flexDirection: 'row', gap: space.s }}><View style={{ flex: 1 }}><Button testID="add" label="Add" kind="primary" disabled={!text.trim()} onPress={() => add(text)} /></View><Button label="From a file" icon="file" onPress={importFile} /></View>
            {deck.cards.length ? <Text v="heading" style={{ marginTop: space.m }}>{deck.cards.length} {deck.cards.length === 1 ? 'person' : 'people'}</Text> : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, ${LABEL[item.difficulty]}. Edit`} onPress={() => setEdit(item)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: space.l, borderRadius: radius.s, backgroundColor: pressed ? t.raised : t.surface })}>
            <Text v="strong" style={{ flex: 1 }} numberOfLines={1}>{item.name}</Text><Text v="small">{LABEL[item.difficulty]}</Text>
          </Pressable>
        )} />
      <Dialog visible={edit !== null} title="Edit person" onClose={() => setEdit(null)}>
        <Field label="Name" value={edit?.name ?? ''} onChangeText={(name) => setEdit(edit && { ...edit, name })} maxLength={DECK_LIMITS.cardLength} />
        <Field label="Hint (optional)" value={edit?.hint ?? ''} onChangeText={(hint) => setEdit(edit && { ...edit, hint })} maxLength={DECK_LIMITS.hintLength} />
        {edit ? <DiffPicker value={edit.difficulty} onChange={(difficulty) => setEdit({ ...edit, difficulty })} /> : null}
        <Button label="Save" kind="primary" onPress={saveEdit} />
        <Button label="Remove" kind="danger" onPress={() => { if (edit) save(removeCard(deck, edit.id, Date.now())); setEdit(null); }} />
      </Dialog>
      <Dialog visible={menu} title={deck.name} onClose={() => setMenu(false)}>
        {sharing ? <Button label={deck.shareCode ? 'Share the latest version' : 'Share with friends'} icon="share" disabled={!deck.cards.length} onPress={doShare} /> : null}
        {sharing ? <OnlineTerms sharing onOpen={() => setMenu(false)} /> : null}
        {shareError ? <Text v="small" color={t.danger}>{shareError}</Text> : null}
        {deck.shareCode ? <Button label={`Stop sharing ${deck.shareCode}`} onPress={async () => { try { await unshare(deck); toast('No longer shared'); setMenu(false); } catch (e) { setShareError(roomErrorText((e as { code?: string }).code)); } }} /> : null}
        <Button label="Rename" onPress={() => { setMenu(false); setRename(deck.name); }} />
        <Button label="Duplicate" onPress={() => { const d = duplicateDeck(deck, newId, Date.now()); saveMany([d]); setMenu(false); router.replace(`/decks/${d.id}`); }} />
        <Button label="Export as CSV" disabled={!deck.cards.length} onPress={async () => { setMenu(false); try { await exportFile(`${deck.name}.csv`, deckToCsv(deck), 'text/csv'); } catch { toast('Could not save the file. Try again.'); } }} />
        {bulk && deck.cards.length ? <View style={{ gap: space.s }}><Text v="label">Set everyone to</Text><Chips>{DIFFICULTIES.map((d) => <Chip key={d} role="radio" label={LABEL[d]} on={deck.cards.every((c) => c.difficulty === d)} onPress={() => save({ ...deck, updatedAt: Date.now(), cards: deck.cards.map((c) => ({ ...c, difficulty: d })) })} />)}</Chips></View> : null}
        <Button label="Delete deck" kind="danger" onPress={del} />
        <Button label="Close" kind="plain" onPress={() => setMenu(false)} />
      </Dialog>
      <Dialog visible={rename !== null} title="Rename deck" onClose={() => setRename(null)}>
        <Field label="Deck name" value={rename ?? ''} onChangeText={setRename} maxLength={DECK_LIMITS.nameLength} autoFocus />
        <Button label="Save" kind="primary" disabled={!rename?.trim()} onPress={() => { save({ ...deck, name: cleanText(rename!, DECK_LIMITS.nameLength), updatedAt: Date.now() }); setRename(null); }} />
        <Button label="Cancel" kind="plain" onPress={() => setRename(null)} />
      </Dialog>
    </Screen>
  );
}
