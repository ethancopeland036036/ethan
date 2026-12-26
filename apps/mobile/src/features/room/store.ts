import type { RealtimeChannel } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ContentSelection, Deck, RoomState, Rules } from '@tpg/core';
import { newId } from '@/lib/random';
import { backend, BackendError, rpc } from '@/lib/backend';
import { jsonStorage, PREFIX } from '@/lib/storage';
import { adBreak, setRoundActive } from '@/features/ads/manager';
import { useDecks } from '@/features/decks/store';
import { useStats } from '@/features/stats/store';

export interface MyIdentity { roundId: string; skips: number; name: string; difficulty: 'easy' | 'medium' | 'hard'; image: { url: string; credit: string } | null }

interface RoomStore {
  room: RoomState | null;
  /** The room to return to after the app was closed or crashed. */
  last: { id: string; code: string; nickname: string } | null;
  link: 'live' | 'reconnecting';
  /** Why the player was taken out of the room, shown once on the home screen. */
  notice: string | null;
  /** Only filled after "Reveal My Person". Kept in memory, never on disk. */
  mine: MyIdentity | null;
  clockOffset: number;
  /** Players this phone has blocked. Their nicknames are never shown here. */
  blocked: string[];
  block: (playerId: string) => void;
  create: (nickname: string, rules: Rules, sel: ContentSelection) => Promise<void>;
  join: (code: string, nickname: string) => Promise<void>;
  resume: () => Promise<void>;
  updateSetup: (rules: Rules, sel: ContentSelection, sendDecks: boolean) => Promise<void>;
  act: (fn: string, args?: Record<string, unknown>) => Promise<void>;
  reveal: () => Promise<MyIdentity>;
  hints: (count: number) => Promise<{ hints: string[]; total: number }>;
  leave: () => Promise<void>;
  endRoom: () => Promise<void>;
  sync: () => Promise<void>;
  clearNotice: () => void;
}

const HEARTBEAT_MS = 15_000;
const FALLBACK_MS = 4_000;
let channel: RealtimeChannel | null = null;
let heartbeat: ReturnType<typeof setTimeout> | null = null;
let dueTimer: ReturnType<typeof setTimeout> | null = null;
let syncing: Promise<void> | null = null;
let again = false;
let failures = 0;

const FATAL = new Set(['REMOVED', 'ROOM_ENDED', 'ROOM_NOT_FOUND', 'NOT_IN_ROOM']);

const mask = (r: RoomState, blocked: readonly string[]): RoomState => (blocked.length ? { ...r, players: r.players.map((p) => (blocked.includes(p.id) ? { ...p, nickname: 'Blocked player' } : p)) } : r);

function deckCards(sel: ContentSelection, decks: readonly Deck[]) {
  return sel.deckIds.flatMap((id) => decks.find((d) => d.id === id)?.cards ?? []).map(({ name, difficulty, hint }) => ({ name, difficulty, hint: hint ?? '' })).slice(0, 2000);
}

export const useRoom = create<RoomStore>()(
  persist(
    (set, get) => {
      const stop = () => {
        if (heartbeat) clearTimeout(heartbeat);
        if (dueTimer) clearTimeout(dueTimer);
        heartbeat = dueTimer = null;
        if (channel) void backend().removeChannel(channel);
        channel = null;
      };

      const exit = (notice: string | null) => {
        stop();
        setRoundActive(false);
        set({ room: null, last: null, mine: null, notice, link: 'live' });
      };

      const schedule = () => {
        if (heartbeat) clearTimeout(heartbeat);
        const live = channel?.state === 'joined' && failures === 0;
        heartbeat = setTimeout(() => void get().sync(), live ? HEARTBEAT_MS : FALLBACK_MS);
      };

      /** Accepts a snapshot unless a newer one has already arrived. */
      const apply = (raw: RoomState) => {
        const prev = get().room;
        const next = mask(raw, get().blocked);
        if (prev && prev.id === next.id && next.version < prev.version) return;
        failures = 0;
        const mine = get().mine;
        const me = next.players.find((p) => p.isMe);
        const keep = mine && mine.roundId === next.roundId && mine.skips === (me?.round?.skips ?? 0);
        set({
          room: next, link: 'live', mine: keep ? mine : null, clockOffset: Date.parse(next.serverNow) - Date.now(),
          last: { id: next.id, code: next.code, nickname: me?.nickname ?? get().last?.nickname ?? '' },
        });
        setRoundActive(next.status === 'playing' || next.status === 'paused');

        if (prev?.id === next.id && prev.status !== 'results' && next.status === 'results') onResults(next);

        // Ask again the moment something is due instead of polling quickly the whole time.
        if (dueTimer) clearTimeout(dueTimer);
        const due = [next.roundEndsAt, next.nextRoundAt, ...next.players.map((p) => (p.round && ['hidden', 'revealed'].includes(p.round.status) ? p.round.deadline : null))]
          .flatMap((t) => (t ? [Date.parse(t) - Date.parse(next.serverNow)] : [])).filter((ms) => ms > -1000);
        if (due.length) dueTimer = setTimeout(() => void get().sync(), Math.max(Math.min(...due), 0) + 250 + Math.random() * 500);
        schedule();
      };

      const onResults = (r: RoomState) => {
        const me = r.players.find((p) => p.isMe);
        const add = useStats.getState().add;
        if (me?.round && me.round.status !== 'waiting') {
          if (me.round.status === 'guessed') add({ type: 'guessed', difficulty: get().mine?.difficulty ?? 'medium', first: me.round.rank === 1 });
          else add({ type: 'missed' });
          for (let i = 0; i < me.round.skips; i++) add({ type: 'skipped' });
        }
        if (r.gameOver) {
          const top = Math.max(...r.players.map((p) => p.score));
          if (r.rules.scoring && me && me.score === top && top > 0) add({ type: 'won' });
          // Long enough to read the final results first.
          setTimeout(() => { if (get().room?.gameOver && get().room?.id === r.id) void adBreak('game_over'); }, 6000);
        }
      };

      const listen = async (id: string) => {
        if (channel?.topic.endsWith(id) && channel.state === 'joined') return;
        if (channel) await backend().removeChannel(channel);
        await backend().realtime.setAuth();
        channel = backend().channel(`room:${id}`, { config: { private: true } })
          .on('broadcast', { event: 'changed' }, (m) => { if (Number(m.payload?.v ?? Infinity) > (get().room?.version ?? 0)) void get().sync(); })
          .subscribe((s) => { if (s === 'SUBSCRIBED') void get().sync(); else if (get().room) schedule(); });
      };

      const fail = (e: unknown): never => {
        if (e instanceof BackendError && FATAL.has(e.code) && get().room) exit(e.code);
        throw e;
      };

      const enter = async (r: RoomState) => {
        useStats.getState().add({ type: 'game' });
        apply(r);
        await listen(r.id).catch(() => {});
      };

      AppState.addEventListener('change', (s) => {
        if (!get().room) return;
        if (s === 'active') void get().sync().then(() => { const r = get().room; if (r) void listen(r.id).catch(() => {}); });
      });

      return {
        room: null, last: null, link: 'live', notice: null, mine: null, clockOffset: 0, blocked: [],
        block: (id) => { const blocked = [...get().blocked, id].slice(-200); const r = get().room; set({ blocked, room: r && mask(r, blocked) }); },
        create: async (nickname, rules, sel) => {
          stop();
          const cards = deckCards(sel, useDecks.getState().decks);
          await enter(await rpc<RoomState>('create_room', { p_nickname: nickname, p_rules: rules, p_categories: sel.categoryIds, p_difficulties: sel.difficulties, p_cards: cards.length ? cards : null }));
        },
        join: async (code, nickname) => { stop(); await enter(await rpc<RoomState>('join_room', { p_code: code, p_nickname: nickname })); },
        resume: async () => {
          const last = get().last;
          if (!last) return;
          try {
            const r = await rpc<RoomState>('get_room_state', { p_room: last.id });
            apply(r);
            await listen(r.id).catch(() => {});
          } catch (e) {
            if (e instanceof BackendError && FATAL.has(e.code)) set({ last: null });
            throw e;
          }
        },
        updateSetup: async (rules, sel, sendDecks) => {
          const cards = deckCards(sel, useDecks.getState().decks);
          await get().act('update_room', { p_rules: rules, p_categories: sel.categoryIds, p_difficulties: sel.difficulties, p_cards: sendDecks ? cards : null });
        },
        act: async (fn, args = {}) => {
          const r = get().room;
          if (!r) return;
          // Resent once with the same action id when the connection drops, which the server treats as one action.
          const full: Record<string, unknown> = { p_room: r.id, ...args };
          if (fn === 'submit_guess' || fn === 'count_question') full.p_action = newId();
          try {
            const next = await rpc<RoomState>(fn, full).catch((e) => {
              if (e instanceof BackendError && e.code === 'NETWORK') return rpc<RoomState>(fn, full);
              throw e;
            });
            apply(next);
          } catch (e) { fail(e); }
        },
        reveal: async () => {
          const r = get().room;
          if (!r?.roundId) throw new BackendError('ROUND_OVER');
          const cached = get().mine;
          if (cached) return cached;
          try {
            const x = await rpc<{ name: string; skips: number; difficulty: MyIdentity['difficulty']; imageUrl: string | null; imageCredit: string | null }>('reveal_identity', { p_room: r.id, p_round_id: r.roundId });
            const mine: MyIdentity = { roundId: r.roundId, skips: x.skips, name: x.name, difficulty: x.difficulty, image: x.imageUrl ? { url: x.imageUrl, credit: x.imageCredit ?? '' } : null };
            if (get().room?.roundId === mine.roundId) set({ mine });
            return mine;
          } catch (e) { return fail(e); }
        },
        hints: async (count) => {
          const r = get().room;
          try { return await rpc('get_hints', { p_room: r?.id, p_round_id: r?.roundId, p_count: count }); } catch (e) { return fail(e); }
        },
        leave: async () => {
          const id = get().room?.id ?? get().last?.id;
          exit(null);
          if (id) await rpc('leave_room', { p_room: id }).catch(() => {}); // if this is lost, the server drops us after 90 seconds
        },
        endRoom: async () => {
          const id = get().room?.id;
          if (id) { try { await rpc('end_room', { p_room: id }); } catch (e) { fail(e); } }
          exit(null);
        },
        sync: () => {
          // One request at a time; a change that arrives meanwhile triggers exactly one more.
          if (syncing) { again = true; return syncing; }
          syncing = (async () => {
            do {
              again = false;
              const r = get().room;
              if (!r) return;
              try {
                const next = await rpc<RoomState>('get_room_state', { p_room: r.id });
                if (get().room?.id === next.id) apply(next);
              } catch (e) {
                if (e instanceof BackendError && FATAL.has(e.code)) return exit(e.code);
                failures++;
                if (failures >= 2) set({ link: 'reconnecting' });
                schedule();
              }
            } while (again);
          })().finally(() => { syncing = null; });
          return syncing;
        },
        clearNotice: () => set({ notice: null }),
      };
    },
    { name: `${PREFIX}room`, storage: jsonStorage, partialize: (s) => ({ last: s.last, blocked: s.blocked }) },
  ),
);
