import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { describeRules, roomErrorText, rulesEqual } from '@tpg/core';
import { ContentPicker, usePool } from '@/features/room/ContentPicker';
import { openDraft, useDraft } from '@/features/room/draft';
import { OnlineTerms } from '@/features/room/OnlineTerms';
import { useRoom } from '@/features/room/store';
import { useConfig } from '@/features/remote/store';
import { usePrefs } from '@/features/prefs/store';
import { Button, Field, Row, Screen, Text } from '@/ui/kit';
import { space, useTheme } from '@/ui/theme';

/** Creates a room, or changes the current one between rounds. */
export default function RoomSetup() {
  const t = useTheme();
  const [ready, setReady] = useState(false);
  useEffect(() => { openDraft(); setReady(true); }, []);
  const { rules, selection, editing, decksChanged } = useDraft();
  const room = useRoom((s) => s.room);
  const [nickname, setNickname] = useState(usePrefs.getState().nickname);
  const [error, setError] = useState<string | null>(null);
  const kept = editing && !decksChanged && selection.deckIds.length === 0 ? (room?.customCards ?? 0) : 0;
  const count = usePool(selection).length + kept;
  if (!ready) return null;

  const save = async () => {
    setError(null);
    try {
      if (editing) await useRoom.getState().updateSetup(rules, selection, decksChanged);
      else await useRoom.getState().create(nickname.trim(), rules, selection);
      const keep = { selection, rules: rulesEqual(rules, useConfig.getState().config.defaultRules) ? null : rules };
      usePrefs.getState().set(editing ? keep : { ...keep, nickname: nickname.trim() });
      if (editing) router.back(); else router.replace('/room');
    } catch (e) { setError(roomErrorText((e as { code?: string }).code)); }
  };
  const changed = describeRules(rules);

  return (
    <Screen title={editing ? 'Game setup' : 'Create Room'} footer={
      <>
        {error ? <Text color={t.danger} center accessibilityLiveRegion="assertive">{error}</Text> : null}
        <Button testID="save-room" label={count < 2 ? 'Choose a category' : editing ? 'Save' : 'Create Room'} kind="primary" big disabled={count < 2 || (!editing && !nickname.trim())} onPress={save} />
      </>
    }>
      {editing ? null : <View style={{ gap: space.s }}><Field label="Your nickname" value={nickname} onChangeText={setNickname} maxLength={20} autoCorrect={false} autoCapitalize="words" returnKeyType="done" testID="nickname" /><OnlineTerms /></View>}
      <Row testID="edit-rules" title="Game rules" detail={changed.length ? changed.slice(0, 3).join(' · ') + (changed.length > 3 ? ` · ${changed.length - 3} more` : '') : 'No timer, unlimited questions'} onPress={() => router.push('/room/rules')} />
      <ContentPicker value={selection} extraCards={kept} onChange={(s) => useDraft.setState({ selection: s, decksChanged: decksChanged || s.deckIds !== selection.deckIds })} />
    </Screen>
  );
}
