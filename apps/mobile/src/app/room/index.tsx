import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { buildLink, describeCategories, describeRules, leaders, roomErrorText, type RoomState } from '@tpg/core';
import { OWNER } from '@/config/owner';
import { adBreak } from '@/features/ads/manager';
import { IdentityDisplay } from '@/features/display/IdentityDisplay';
import { useIdentities } from '@/features/identities/store';
import { reportCard, RoomPlayers, run } from '@/features/room/RoomPlayers';
import { useRoom } from '@/features/room/store';
import { clock, useCountdown } from '@/features/room/useCountdown';
import { Confetti } from '@/ui/Confetti';
import { success } from '@/ui/haptics';
import { Button, Card, confirm, Dialog, IconButton, Row, Screen, Text, toast } from '@/ui/kit';
import { font, space, useTheme } from '@/ui/theme';

export default function RoomScreen() {
  const room = useRoom((s) => s.room);
  const link = useRoom((s) => s.link);
  const reveal = useRoom((s) => s.reveal);
  const [showing, setShowing] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const gone = !room;
  useEffect(() => { if (gone) router.dismissTo('/'); }, [gone]);
  if (!room) return null;

  const me = room.players.find((p) => p.isMe)!;
  const playing = room.status === 'playing' || room.status === 'paused';
  const status = me?.round?.status;
  // The card belongs to one round and one person: a new deal or the end of the round takes it down.
  const cardKey = `${room.roundId}:${me?.round?.skips}`;
  const open = showing === cardKey && playing && (status === 'hidden' || status === 'revealed');

  const quit = async () => {
    setMenu(false);
    if (await confirm({ title: 'Leave this room?', message: me.isHost && room.players.length > 1 ? 'Someone else will become the host.' : undefined, yes: 'Leave', danger: true })) await useRoom.getState().leave();
  };
  const endAll = async () => {
    setMenu(false);
    if (await confirm({ title: 'End the room for everyone?', yes: 'End room', danger: true })) await useRoom.getState().endRoom().catch((e) => toast(roomErrorText(e.code)));
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen covered={open} onBack={quit} right={
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {link === 'reconnecting' ? <Text v="small" accessibilityLiveRegion="polite">Reconnecting…</Text> : null}
          <IconButton icon="more" label="Room options" onPress={() => setMenu(true)} />
        </View>
      } footer={<HostBar room={room} host={me.isHost} />}>
        {room.status === 'lobby' ? <Lobby room={room} /> : playing ? <Round room={room} onShow={() => setShowing(cardKey)} /> : <Results room={room} />}
      </Screen>
      {open ? <IdentityDisplay load={reveal} errorText={(e) => roomErrorText((e as { code?: string }).code)} onHide={() => setShowing(null)} /> : null}
      <Dialog visible={menu} title={`Room ${room.code}`} onClose={() => setMenu(false)}>
        <Button label="Card appearance" onPress={() => { setMenu(false); router.push('/display'); }} />
        {me.isHost && !playing ? <Button label="Reset scores" onPress={async () => { setMenu(false); await run('reset_scores'); }} /> : null}
        <Button label="Leave room" kind="danger" onPress={quit} />
        {me.isHost ? <Button label="End room for everyone" kind="danger" onPress={endAll} /> : null}
        <Button label="Close" kind="plain" onPress={() => setMenu(false)} />
      </Dialog>
    </View>
  );
}

function SetupSummary({ room, host }: { room: RoomState; host: boolean }) {
  const categories = useIdentities((s) => s.categories);
  const cats = describeCategories(room.categoryIds, categories);
  const diff = room.difficulties.length === 0 || room.difficulties.length === 3 ? 'Mixed difficulty' : room.difficulties.map((d) => d[0]!.toUpperCase() + d.slice(1)).join(' and ');
  const title = [cats, room.customCards ? 'custom decks' : ''].filter(Boolean).join(' and ');
  const detail = [diff, ...describeRules(room.rules)].join(' · ');
  return <Row testID="game-setup" title={title[0]!.toUpperCase() + title.slice(1)} detail={detail} onPress={host ? () => router.push('/room/setup') : undefined} />;
}

function Lobby({ room }: { room: RoomState }) {
  const t = useTheme();
  const [qr, setQr] = useState(false);
  const me = room.players.find((p) => p.isMe)!;
  const url = buildLink({ type: 'room', code: room.code }, OWNER.webBase, OWNER.scheme);
  const invite = async () => {
    const message = `Join my game on ${OWNER.appName}. Room code: ${room.code}\n${url}`;
    try { await Share.share({ message }); } catch { await Clipboard.setStringAsync(message); toast('Invitation copied'); }
  };
  const ready = async () => { if (await run('set_ready', { p_ready: !me.ready }) && !me.ready) void adBreak('lobby_break'); };
  return (
    <>
      <View style={{ alignItems: 'center', gap: space.s }}>
        <Text v="label">Room code</Text>
        <Text testID="room-code" selectable accessibilityLabel={`Room code ${room.code.split('').join(' ')}`} color={t.goldText} maxFontSizeMultiplier={1.1} style={{ fontFamily: font.display, fontSize: 76, lineHeight: 80, letterSpacing: 6 }}>{room.code}</Text>
        <View style={{ flexDirection: 'row', gap: space.s }}>
          <Button label="Invite" icon="share" onPress={invite} />
          <Button label="QR code" icon="qr" onPress={() => setQr(true)} />
        </View>
      </View>
      <SetupSummary room={room} host={me.isHost} />
      <View style={{ gap: space.m }}>
        <Text v="heading">{room.players.length} {room.players.length === 1 ? 'player' : 'players'}</Text>
        <RoomPlayers room={room} showScores={room.rules.scoring && room.players.some((p) => p.score !== 0)} />
        {me.isHost ? null : <Button testID="ready" label={me.ready ? 'Ready. Waiting for the host' : 'I’m ready'} icon={me.ready ? 'check' : undefined} onPress={ready} />}
      </View>
      <Dialog visible={qr} title="Scan to join" onClose={() => setQr(false)}>
        <View accessible accessibilityLabel={`QR code for room ${room.code}`} style={{ alignSelf: 'center', padding: 18, backgroundColor: '#FFFFFF', borderRadius: 16 }}><QRCode value={url} size={220} ecl="M" /></View>
        <Text center color={t.muted}>Point your phone’s camera here</Text>
        <Button label="Close" kind="plain" onPress={() => setQr(false)} />
      </Dialog>
    </>
  );
}

function Round({ room, onShow }: { room: RoomState; onShow: () => void }) {
  const t = useTheme();
  const me = room.players.find((p) => p.isMe)!;
  const r = me.round!;
  const { rules } = room;
  // The server adds a few seconds so everyone can reveal; the clock waits at the full time meanwhile.
  const roundRaw = useCountdown(room.roundEndsAt);
  const roundLeft = roundRaw === null ? null : Math.min(roundRaw, rules.roundSeconds || roundRaw);
  const mineLeft = useCountdown(r.deadline);
  const [hints, setHints] = useState<{ hints: string[]; total: number } | null>(null);
  const myKey = `${room.roundId}:${r.skips}`;
  useEffect(() => { setHints(null); }, [myKey]);
  const mine = useRoom((s) => s.mine);
  const turn = room.players.find((p) => p.id === room.turnPlayerId);
  const id = { p_round_id: room.roundId };
  const paused = room.status === 'paused';

  const correct = async () => { if (await run('submit_guess', { ...id, p_correct: true })) success(); };
  const hint = async () => {
    try { setHints(await useRoom.getState().hints(Math.max(hints?.hints.length ?? 0, r.hintsUsed) + 1)); } catch (e) { toast(roomErrorText((e as { code?: string }).code)); }
  };
  const countWrong = rules.guessLimit > 0 || (rules.scoring && rules.penaltyWrong > 0);
  const countQuestions = rules.questionLimit > 0 || (rules.turnRotation && turn?.isMe);
  const outOfQuestions = rules.questionLimit > 0 && r.questions >= rules.questionLimit;

  return (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: space.s }}>
        <Text v="heading">Round {room.roundNumber}{rules.rounds ? ` of ${rules.rounds}` : ''}</Text>
        <Text v="heading" testID="round-timer" color={t.goldText} style={{ fontVariant: ['tabular-nums'] }}>{paused ? 'Paused' : roundLeft !== null ? clock(roundLeft) : mineLeft !== null ? clock(mineLeft) : ''}</Text>
      </View>
      {turn ? (
        <Card accent><View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text v="strong" style={{ flex: 1 }}>{turn.isMe ? 'Your turn to ask' : `${turn.nickname} is asking`}</Text>
          {!turn.isMe && me.isHost ? <Button label="Next" kind="plain" onPress={() => run('pass_turn', { p_from: turn.id })} /> : null}
        </View></Card>
      ) : null}
      <View style={{ gap: space.m, paddingVertical: space.m }}>
        {r.status === 'hidden' ? (
          <>
            <Button testID="reveal" label="Reveal My Person" kind="primary" big onPress={onShow} />
            {rules.allowSkip && r.skips > 0 ? <Text v="small" center>You have someone new</Text> : null}
          </>
        ) : r.status === 'revealed' ? (
          <>
            <Text v="title" center>Who are you?</Text>
            {rules.questionStyle === 'yesno' ? <Text v="small" center>Yes or no questions only</Text> : null}
            {hints?.hints.map((h) => <Card key={h}><Text>{h}</Text></Card>)}
            <Button testID="correct" label="I got it" kind="primary" big onPress={correct} />
            <Button testID="show-again" label="Show again" onPress={onShow} />
            {countWrong ? <Button testID="wrong" label={rules.guessLimit ? `Wrong guess (${rules.guessLimit - r.wrongGuesses} left)` : 'Wrong guess'} onPress={() => run('submit_guess', { ...id, p_correct: false })} /> : null}
            {countQuestions ? <Button testID="question" disabled={outOfQuestions} label={rules.questionLimit ? (outOfQuestions ? 'No questions left' : `I asked a question (${rules.questionLimit - r.questions} left)`) : 'Done asking'} onPress={() => run('count_question', id)} /> : null}
            {rules.hints && (!hints || hints.hints.length < hints.total) ? <Button label={hints ? 'Another hint' : 'Give me a hint'} onPress={hint} /> : null}
            {rules.allowSkip ? <Button label="Skip this person" kind="plain" onPress={() => run('skip_identity', { ...id, p_skips: r.skips })} /> : null}
          </>
        ) : r.status === 'pending' ? <Text v="title" center>Waiting for the host to confirm</Text>
          : r.status === 'guessed' ? (
            <View><Text v="small" center>You were</Text><Text v="title" center testID="was">{r.identity}</Text>{rules.scoring ? <Text v="heading" center color={t.goldText}>+{r.points}</Text> : null}<Button label="Report this card" kind="quiet" onPress={() => reportCard(r.identity!)} /><Confetti key={myKey} /></View>
          ) : r.status === 'out' ? (
            <View><Text v="title" center>{rules.guessLimit && r.wrongGuesses >= rules.guessLimit ? 'Out of guesses' : 'Time is up'}</Text>{mine ? <Text v="body" center>You were {mine.name}</Text> : null}</View>
          ) : <Text v="title" center>You are in the next round</Text>}
      </View>
      <RoomPlayers room={room} showScores={rules.scoring} />
    </>
  );
}

function Results({ room }: { room: RoomState }) {
  const t = useTheme();
  const next = useCountdown(room.nextRoundAt);
  const first = room.players.find((p) => p.round?.rank === 1);
  const top = leaders(room.players);
  const byScore = room.gameOver && room.rules.scoring && (top[0]?.score ?? 0) > 0;
  const names = top.map((p) => p.nickname);
  const title = byScore ? `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} win` : `${names[0]} wins`}` : first ? `${first.nickname} got it first` : 'Nobody got it';
  return (
    <>
      <View style={{ gap: space.xs, paddingTop: space.m }}>
        <Text v="label">{room.gameOver ? 'Final results' : `Round ${room.roundNumber}`}</Text>
        <Text v="title" testID="result" color={byScore || first ? t.goldText : undefined}>{title}</Text>
        {next !== null ? <Text v="small">Next round in {next}</Text> : null}
      </View>
      <RoomPlayers room={room} showScores={room.rules.scoring} />
      <SetupSummary room={room} host={room.players.some((p) => p.isMe && p.isHost)} />
      {byScore || first ? <Confetti key={room.roundId} /> : null}
    </>
  );
}

function HostBar({ room, host }: { room: RoomState; host: boolean }) {
  if (!host) return room.status === 'results' ? <Text v="small" center>Waiting for the host to start the next round</Text> : null;
  const enough = room.players.filter((p) => p.online).length >= 2;
  const start = () => run('start_round', { p_round: room.roundNumber });
  const end = async () => { if (await confirm({ title: 'End this round?', message: 'Everyone’s person will be shown.', yes: 'End round' })) await run('end_round', { p_round_id: room.roundId }); };
  if (room.status === 'playing' || room.status === 'paused') {
    const timed = room.rules.roundSeconds > 0 || room.rules.playerSeconds > 0;
    return (
      <View style={{ flexDirection: 'row', gap: space.s, justifyContent: 'center' }}>
        {timed ? <Button label={room.status === 'paused' ? 'Resume' : 'Pause'} icon={room.status === 'paused' ? 'play' : 'pause'} onPress={() => run('pause_round', { p_paused: room.status === 'playing' })} /> : null}
        <Button testID="end-round" label="End round" icon="flag" onPress={end} />
      </View>
    );
  }
  return <Button testID="start" label={!enough ? 'Waiting for players' : room.status === 'lobby' ? 'Start Game' : room.gameOver ? 'Play Again' : 'Next Round'} kind="primary" big disabled={!enough} onPress={start} />;
}
