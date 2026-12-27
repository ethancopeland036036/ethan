import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { roomErrorText, versionLess } from '@tpg/core';
import Constants from 'expo-constants';
import { usePrefs } from '@/features/prefs/store';
import { useConfig } from '@/features/remote/store';
import { useRoom } from '@/features/room/store';
import { Button, Card, IconButton, Text, toast } from '@/ui/kit';
import { Logo } from '@/ui/Logo';
import { tick } from '@/ui/haptics';
import { font, MAX_WIDTH, radius, space, useTheme } from '@/ui/theme';

function Option({ label, onPress, primary, testID }: { label: string; onPress: () => void; primary?: boolean; testID: string }) {
  const t = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={() => { tick(); onPress(); }}
      style={({ pressed }) => ({ minHeight: 72, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, backgroundColor: primary ? (pressed ? t.goldSoft : t.gold) : pressed ? t.raised : t.surface, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      <Text v="heading" accessibilityRole="none" color={primary ? t.onGold : t.text} style={{ fontSize: 28, lineHeight: 34 }}>{label}</Text>
    </Pressable>
  );
}

export default function Home() {
  const t = useTheme();
  const { notice, clearNotice, last, room, resume, leave } = useRoom();
  const { features, announcement, minSupportedVersion } = useConfig((s) => s.config);
  const dismissed = usePrefs((s) => s.dismissedAnnouncement);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (notice) { toast(roomErrorText(notice)); clearNotice(); } }, [notice, clearNotice]);

  const old = versionLess(Constants.expoConfig?.version ?? '1.0.0', minSupportedVersion);
  const online = (path: '/room/setup' | '/room/join') => () => {
    if (old) toast('Update the app from the store to play in rooms.');
    else router.push(path);
  };
  const rejoin = async () => {
    if (room) return router.push('/room');
    setBusy(true);
    try { await resume(); router.push('/room'); } catch (e) { toast(roomErrorText((e as { code?: string }).code)); } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space.l, paddingBottom: space.m }}>
        <View style={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: space.l, paddingVertical: space.xxl }}>
          <Logo size={150} color={t.gold} />
          <Text v="title" center maxFontSizeMultiplier={1.1} style={{ fontFamily: font.display, fontSize: 52, lineHeight: 50 }}>{'The Podcast\nGame'}</Text>
        </View>
        <View style={{ gap: space.m }}>
          {announcement && announcement.id !== dismissed ? (
            <Card><Text v="strong">{announcement.title}</Text>{announcement.body ? <Text v="small">{announcement.body}</Text> : null}
              <Button label="Got it" kind="plain" onPress={() => usePrefs.getState().set({ dismissedAnnouncement: announcement.id })} /></Card>
          ) : null}
          {last ? (
            <Card accent style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}><Text v="strong">Room {last.code}</Text><Text v="small">You are still in this game</Text></View>
              <Button label="Leave" kind="plain" onPress={leave} />
              <Button label="Return" kind="primary" busy={busy} onPress={rejoin} />
            </Card>
          ) : null}
          <Option testID="quick-play" primary label="Quick Play" onPress={() => router.push('/quick')} />
          {features.multiplayer ? (
            <>
              <Option testID="create-room" label="Create Room" onPress={online('/room/setup')} />
              <Option testID="join-room" label="Join Room" onPress={online('/room/join')} />
            </>
          ) : null}
          <Option testID="custom-decks" label="Custom Decks" onPress={() => router.push('/decks')} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.l, paddingTop: space.l }}>
          <IconButton icon="settings" label="Settings" color={t.muted} onPress={() => router.push('/settings')} />
          <IconButton icon="help" label="How to play" color={t.muted} onPress={() => router.push('/how-to-play')} />
          <IconButton icon="chart" label="Your stats" color={t.muted} onPress={() => router.push('/stats')} />
          {features.premium ? <IconButton icon="crown" label="Premium" color={t.muted} onPress={() => router.push('/premium')} /> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
