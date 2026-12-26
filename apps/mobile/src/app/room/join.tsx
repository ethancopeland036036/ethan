import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { parseInvite, roomErrorText, ROOM_CODE_LENGTH } from '@tpg/core';
import { OnlineTerms } from '@/features/room/OnlineTerms';
import { useRoom } from '@/features/room/store';
import { usePrefs } from '@/features/prefs/store';
import { Button, Field, Screen, Text } from '@/ui/kit';
import { font, useTheme } from '@/ui/theme';

export default function JoinRoom() {
  const t = useTheme();
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState((params.code ?? '').toUpperCase());
  const [nickname, setNickname] = useState(usePrefs.getState().nickname);
  const [error, setError] = useState<string | null>(null);
  const invite = parseInvite(code);
  const valid = invite?.type === 'room' && nickname.trim() !== '';

  const change = (v: string) => {
    setError(null);
    // Pasting a whole invitation works too.
    const link = v.length > ROOM_CODE_LENGTH + 2 ? parseInvite(v) : null;
    setCode(link?.type === 'room' ? link.code : v.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, ROOM_CODE_LENGTH));
  };
  const join = async () => {
    if (!valid) return;
    setError(null);
    try {
      await useRoom.getState().join(invite.code, nickname.trim());
      usePrefs.getState().set({ nickname: nickname.trim() });
      router.replace('/room');
    } catch (e) { setError(roomErrorText((e as { code?: string }).code)); }
  };

  return (
    <Screen title="Join Room" footer={
      <>
        {error ? <Text color={t.danger} center accessibilityLiveRegion="assertive">{error}</Text> : null}
        <Button testID="join" label="Join" kind="primary" big disabled={!valid} onPress={join} />
      </>
    }>
      <Field testID="code" label="Room code" value={code} onChangeText={change} autoCapitalize="characters" autoCorrect={false} autoFocus={!params.code} style={{ fontFamily: font.display, fontSize: 40, letterSpacing: 6, minHeight: 76 }} />
      <Field testID="nickname" label="Your nickname" value={nickname} onChangeText={(v) => { setNickname(v); setError(null); }} maxLength={20} autoCorrect={false} autoCapitalize="words" returnKeyType="join" onSubmitEditing={join} />
      <OnlineTerms />
    </Screen>
  );
}
