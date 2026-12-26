import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { roomErrorText, type RoomPlayer, type RoomState } from '@tpg/core';
import { useRoom } from './store';
import { Button, confirm, Dialog, Text, toast } from '@/ui/kit';
import { tick } from '@/ui/haptics';
import { Icon } from '@/ui/Icon';
import { radius, space, useTheme } from '@/ui/theme';

/** Runs a room action and shows its error, if any, as a short message. */
export async function run(fn: string, args?: Record<string, unknown>): Promise<boolean> {
  try { await useRoom.getState().act(fn, args); return true; } catch (e) { toast(roomErrorText((e as { code?: string }).code)); return false; }
}

const STATUS: Record<NonNullable<RoomPlayer['round']>['status'], string> = {
  hidden: 'Not revealed yet', revealed: 'Guessing', pending: 'Says they got it', guessed: 'Got it', out: 'Out this round', waiting: 'In next round',
};

export const reportCard = (name: string) => router.push({ pathname: '/report', params: { kind: 'card', target: '', content: name } });

export function RoomPlayers({ room, showScores }: { room: RoomState; showScores: boolean }) {
  const t = useTheme();
  const [menu, setMenu] = useState<RoomPlayer | null>(null);
  const host = room.players.some((p) => p.isMe && p.isHost);
  const inRound = room.status === 'playing' || room.status === 'paused';
  const list = showScores ? [...room.players].sort((a, b) => b.score - a.score) : room.players;
  const target = menu ? { p_player: menu.id } : {};

  return (
    <View style={{ gap: space.s }}>
      {list.map((p) => {
        const r = p.round;
        const detail = !p.online ? 'Reconnecting' : inRound && r ? (room.turnPlayerId === p.id ? 'Asking now' : STATUS[r.status])
          : room.status === 'results' && r ? (r.identity ?? STATUS[r.status]) : p.ready ? 'Ready' : '';
        const gold = r?.status === 'guessed' || (inRound && room.turnPlayerId === p.id);
        return (
          <View key={p.id} testID={`player-${p.nickname}`} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderRadius: radius.m, paddingLeft: space.l, minHeight: 58, opacity: p.online ? 1 : 0.55 }}>
            <View style={{ flex: 1, paddingVertical: space.s }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text v="strong" numberOfLines={1} style={{ flexShrink: 1 }}>{p.nickname}{p.isMe ? ' (you)' : ''}</Text>
                {p.isHost ? <View accessible accessibilityLabel="Host"><Icon name="crown" size={16} color={t.goldText} /></View> : null}
              </View>
              {detail ? <Text v="small" color={gold ? t.goldText : undefined}>{detail}</Text> : null}
            </View>
            {host && r?.status === 'pending' ? (
              <View style={{ flexDirection: 'row' }}>
                <Button label="No" kind="plain" onPress={() => run('confirm_guess', { p_round_id: room.roundId, p_player: p.id, p_ok: false })} />
                <Button label="Correct" kind="primary" onPress={() => run('confirm_guess', { p_round_id: room.roundId, p_player: p.id, p_ok: true })} />
              </View>
            ) : null}
            {showScores ? <Text v="heading" style={{ minWidth: 40, textAlign: 'right' }}>{p.score}</Text> : null}
            {p.isMe ? <View style={{ width: space.l }} /> : (
              <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${p.nickname}`} onPress={() => { tick(); setMenu(p); }} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name="more" color={t.muted} /></Pressable>
            )}
          </View>
        );
      })}
      <Dialog visible={menu !== null} title={menu?.nickname ?? ''} onClose={() => setMenu(null)}>
        {host ? <Button label="Make host" onPress={async () => { await run('transfer_host', target); setMenu(null); }} /> : null}
        {host ? <Button label="Remove from room" kind="danger" onPress={async () => {
          const name = menu?.nickname; setMenu(null);
          if (await confirm({ title: `Remove ${name}?`, message: 'They will not be able to rejoin this room.', yes: 'Remove', danger: true })) await run('remove_player', target);
        }} /> : null}
        {menu && menu.nickname !== 'Blocked player' ? <Button label="Block" onPress={async () => {
          const p = menu; setMenu(null);
          if (await confirm({ title: `Block ${p.nickname}?`, message: 'You will no longer see their nickname. Leave the room or ask the host to remove them if you do not want to play with them.', yes: 'Block', danger: true })) useRoom.getState().block(p.id);
        }} /> : null}
        {menu?.round?.identity ? <Button label="Report this card" onPress={() => { const name = menu.round!.identity!; setMenu(null); reportCard(name); }} /> : null}
        <Button label="Report player" onPress={() => { const p = menu; setMenu(null); router.push({ pathname: '/report', params: { kind: 'player', target: p?.id, content: p?.nickname } }); }} />
        <Button label="Close" kind="plain" onPress={() => setMenu(null)} />
      </Dialog>
    </View>
  );
}
