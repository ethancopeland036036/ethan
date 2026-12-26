import { afterAll, describe, expect, it } from 'vitest';
import { RULE_DEFS, RULE_KEYS, sanitizeRules, turnPoints, DEFAULT_RULES } from '../../packages/core/src';
import { begin, Guest, party, pool, sql, syncAll } from './helpers';
afterAll(() => pool.end());

const offline = (g: Guest, seconds: number) => sql(`update room_players set last_seen_at = now() - make_interval(secs => $2) where user_id = $1`, [g.uid, seconds]);

describe('rooms', () => {
  it('creates a room with a readable code and lets a guest join by any spelling of it', async () => {
    const [a, b] = [await Guest.create(), await Guest.create()];
    await a.create('Ann');
    expect(a.state.code).toMatch(/^[2-9A-HJKMNP-TV-Z]{6}$/);
    await b.join(` ${a.state.code.slice(0, 3).toLowerCase()}-${a.state.code.slice(3)} `, 'Bob');
    await a.sync();
    expect(a.state.players.map((p) => [p.nickname, p.isHost])).toEqual([['Ann', true], ['Bob', false]]);
  });
  it('explains why someone cannot join', async () => {
    const [a, b] = await party(2);
    const c = await Guest.create();
    await expect(c.join('ZZZZZZ', 'Cat')).rejects.toThrow('ROOM_NOT_FOUND');
    await expect(c.join(a!.state.code, 'p1')).rejects.toThrow('NICKNAME_TAKEN');
    await expect(c.join(a!.state.code, '   ')).rejects.toThrow('NICKNAME_INVALID');
    await expect(c.join(a!.state.code, 'sh1t')).rejects.toThrow('TEXT_NOT_ALLOWED');
    await sql(`update rooms set max_players = 2 where id = $1`, [a!.room]);
    await expect(c.join(a!.state.code, 'Cat')).rejects.toThrow('ROOM_FULL');
    await b!.join(a!.state.code, 'P1'); // someone already in the room can always come back
  });
  it('accepts a full table of 20 joining at once', async () => {
    const host = await Guest.create();
    await host.create('Host');
    const rest = await Promise.all(Array.from({ length: 19 }, () => Guest.create()));
    await Promise.all(rest.map((g, i) => g.join(host.state.code, `G${i}`)));
    await expect((await Guest.create()).join(host.state.code, 'Late')).rejects.toThrow('ROOM_FULL');
    const all = [host, ...rest];
    await syncAll(all);
    expect(host.state.players).toHaveLength(20);
    await begin(all);
    const names = (await Promise.all(all.map((g) => g.reveal()))).map((r) => r.name);
    expect(new Set(names).size).toBe(20);
  });
  it('needs two players and some content', async () => {
    const a = await Guest.create();
    await expect(a.create('A', {}, [])).rejects.toThrow('NO_CONTENT');
    await a.create('A');
    await expect(a.start()).rejects.toThrow('NEED_PLAYERS');
  });
});

describe('secrecy', () => {
  it('never sends anyone a name they should not have', async () => {
    const g = await party(4);
    await begin(g);
    const names = new Map<Guest, string>();
    for (const x of g) names.set(x, (await x.reveal()).name);
    await syncAll(g);
    for (const x of g) {
      const text = JSON.stringify(x.state);
      for (const n of names.values()) expect(text).not.toContain(JSON.stringify(n));
      expect(x.state.players.every((p) => p.round!.identity === null)).toBe(true);
    }
    await g[1]!.guess(true);
    await syncAll(g);
    // Host included: only the player who has guessed is shown.
    expect(g[0]!.state.players.map((p) => p.round!.identity)).toEqual([null, names.get(g[1]!), null, null]);
  });
  it('shows everyone at the end of the round', async () => {
    const g = await party(2);
    await begin(g);
    const n = (await g[1]!.reveal()).name;
    await g[0]!.act('end_round');
    await g[1]!.sync();
    expect(g[1]!.state.status).toBe('results');
    expect(g[1]!.me.round).toMatchObject({ identity: n, status: 'out' });
  });
});

describe('host rights', () => {
  it('refuses every host action from a player', async () => {
    const g = await party(3);
    const p = g[1]!, other = g[2]!.me.id;
    await p.sync();
    const calls: [string, Record<string, unknown>][] = [
      ['start_round', { p_round: 0 }], ['end_round', { p_round_id: crypto.randomUUID() }], ['pause_round', { p_paused: true }], ['reset_scores', {}], ['remove_player', { p_player: other }],
      ['transfer_host', { p_player: p.me.id }], ['end_room', {}], ['confirm_guess', { p_round_id: crypto.randomUUID(), p_player: p.me.id, p_ok: true }],
      ['update_room', { p_rules: {}, p_categories: ['nba'], p_difficulties: [] }],
    ];
    for (const [fn, args] of calls) await expect(p.rpc(fn, { p_room: p.room, ...args }), fn).rejects.toThrow('NOT_HOST');
  });
  it('removes a player for good', async () => {
    const g = await party(3);
    await g[0]!.rpc('remove_player', { p_room: g[0]!.room, p_player: g[2]!.me.id });
    expect(g[0]!.state.players).toHaveLength(2);
    await expect(g[2]!.sync()).rejects.toThrow('REMOVED');
    await expect(g[2]!.join(g[0]!.state.code, 'New name')).rejects.toThrow('REMOVED');
  });
  it('transfers hosting', async () => {
    const g = await party(2);
    await g[0]!.rpc('transfer_host', { p_room: g[0]!.room, p_player: g[1]!.me.id });
    expect(g[0]!.me.isHost).toBe(false);
    await g[1]!.sync();
    expect((await g[1]!.start()).status).toBe('playing');
  });
  it('hands over when the host leaves, or has been gone 45 seconds, but not sooner', async () => {
    const g = await party(3);
    await g[0]!.rpc('leave_room', { p_room: g[0]!.room });
    await g[1]!.sync();
    expect(g[1]!.me.isHost).toBe(true);
    await offline(g[1]!, 30);
    await g[2]!.sync();
    expect(g[2]!.me.isHost).toBe(false);
    await offline(g[1]!, 50);
    await g[2]!.sync();
    expect(g[2]!.me.isHost).toBe(true);
    await g[1]!.sync(); // the old host reconnects as a player
    expect(g[1]!.me.isHost).toBe(false);
  });
  it('ends the room for everyone', async () => {
    const g = await party(2);
    await g[0]!.rpc('end_room', { p_room: g[0]!.room });
    await expect(g[1]!.sync()).rejects.toThrow('ROOM_ENDED');
    await expect(g[1]!.join(g[0]!.state.code, 'P1')).rejects.toThrow('ROOM_NOT_FOUND');
  });
});

describe('rounds', () => {
  it('ends when everyone has guessed, and does not repeat anyone next round', async () => {
    const g = await party(3, {}, ['wnba']);
    const seen = new Set<string>();
    for (let r = 1; r <= 4; r++) {
      await begin(g);
      for (const x of g) { const n = (await x.reveal()).name; expect(seen.has(n)).toBe(false); seen.add(n); await x.guess(true); }
      await syncAll(g);
      expect(g[0]!.state).toMatchObject({ status: 'results', roundNumber: r });
      expect(g.map((x) => x.me.round!.rank)).toEqual([1, 2, 3]);
    }
  });
  it('can end on the first correct guess', async () => {
    const g = await party(3, { roundEnds: 'first' });
    await begin(g);
    await g[2]!.reveal();
    expect((await g[2]!.guess(true)).status).toBe('results');
  });
  it('ignores double taps and resent actions', async () => {
    const g = await party(2, { scoring: true, penaltyWrong: 2 });
    const start = { p_room: g[0]!.room, p_round: 0 };
    await Promise.all([g[0]!.rpc('start_round', start), g[0]!.rpc('start_round', start), g[0]!.rpc('start_round', start)]);
    await syncAll(g);
    expect(g[0]!.state.roundNumber).toBe(1);
    await g[1]!.reveal();
    const id = crypto.randomUUID();
    await Promise.all([g[1]!.guess(false, id), g[1]!.guess(false, id)]);
    await g[1]!.sync();
    expect(g[1]!.me).toMatchObject({ score: -2, round: { wrongGuesses: 1 } });
    await Promise.all([1, 2, 3].map(() => g[1]!.guess(true)));
    await g[1]!.sync();
    expect(g[1]!.me.score).toBe(13);
  });
  it('cannot be guessed before it is revealed', async () => {
    const g = await party(2);
    await begin(g);
    expect((await g[1]!.guess(true)).players[1]!.round!.status).toBe('hidden');
  });
  it('skips once per tap to someone new, with the penalty', async () => {
    const g = await party(2, { scoring: true, penaltySkip: 3 });
    await begin(g);
    const before = (await g[1]!.reveal()).name;
    await Promise.all([0, 0].map((n) => g[1]!.act('skip_identity', { p_skips: n })));
    await g[1]!.sync();
    expect(g[1]!.me).toMatchObject({ score: -3, round: { skips: 1, status: 'hidden' } });
    expect((await g[1]!.reveal()).name).not.toBe(before);
  });
  it('respects skipping off, guess limits and question limits', async () => {
    const g = await party(2, { allowSkip: false, guessLimit: 2, questionLimit: 1, hints: false });
    await begin(g);
    await g[1]!.reveal();
    await expect(g[1]!.act('skip_identity', { p_skips: 0 })).rejects.toThrow('SKIP_OFF');
    await expect(g[1]!.act('get_hints', { p_count: 1 })).rejects.toThrow('HINTS_OFF');
    await g[1]!.act('count_question', { p_action: crypto.randomUUID() });
    await expect(g[1]!.act('count_question', { p_action: crypto.randomUUID() })).rejects.toThrow('NO_QUESTIONS_LEFT');
    await g[1]!.guess(false);
    expect((await g[1]!.guess(false)).players[1]!.round!.status).toBe('out');
    await expect(g[1]!.guess(true)).rejects.toThrow('TIME_UP');
  });
  it('gives hints one at a time and the description never contains the name', async () => {
    const g = await party(2, {}, ['presidents']);
    await begin(g);
    const h1 = await g[1]!.act<{ hints: string[]; total: number }>('get_hints', { p_count: 1 });
    expect(h1.hints[0]).toContain('US presidents');
    expect((await g[1]!.act<{ hints: string[] }>('get_hints', { p_count: h1.total })).hints.at(-1)).toMatch(/^Initials: /);
    await expect(g[1]!.act('get_hints', { p_count: 9 })).rejects.toThrow('NO_MORE_HINTS');
  });
  it('lets the host confirm guesses when asked to', async () => {
    const g = await party(2, { confirmGuesses: 'host', scoring: true });
    await begin(g);
    await g[1]!.reveal();
    expect((await g[1]!.guess(true)).players[1]!.round!.status).toBe('pending');
    const args = { p_player: g[1]!.me.id };
    await g[0]!.act('confirm_guess', { ...args, p_ok: false });
    await g[1]!.sync();
    expect(g[1]!.me.round).toMatchObject({ status: 'revealed', wrongGuesses: 1 });
    await g[1]!.guess(true);
    await g[0]!.act('confirm_guess', { ...args, p_ok: true });
    await g[1]!.sync();
    expect(g[1]!.me).toMatchObject({ score: 15, round: { status: 'guessed' } });
  });
  it('rotates turns without touching anyone\'s person', async () => {
    const g = await party(3, { turnRotation: true });
    await begin(g);
    const names = (await Promise.all(g.map((x) => x.reveal()))).map((r) => r.name);
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      await syncAll(g);
      const x = g.find((q) => q.me.id === q.state.turnPlayerId)!;
      order.push(x.me.nickname);
      await x.act('count_question', { p_action: crypto.randomUUID() });
    }
    expect(new Set(order.slice(0, 3)).size).toBe(3);
    expect(order[3]).toBe(order[0]);
    expect((await Promise.all(g.map((x) => x.reveal()))).map((r) => r.name)).toEqual(names);
  });
  it('finishes after the last round or at the target score, then starts over from zero', async () => {
    for (const rules of [{ rounds: 1, scoring: true }, { targetScore: 10, scoring: true }]) {
      const g = await party(2, rules);
      await begin(g);
      for (const x of g) { await x.reveal(); await x.guess(true); }
      await syncAll(g);
      expect(g[0]!.state.gameOver).toBe(true);
      expect(g[0]!.me.score).toBe(15);
      await begin(g);
      expect(g[0]!.state).toMatchObject({ gameOver: false, roundNumber: 1, status: 'playing' });
      expect(g[0]!.me.score).toBe(0);
    }
  });
  it('refuses to start when there are not enough people, then recovers', async () => {
    const g = await party(3, {}, [], [], [{ name: 'Mom' }, { name: 'Dad' }]);
    await expect(g[0]!.start()).rejects.toThrow('POOL_TOO_SMALL');
    const rpc = { p_room: g[0]!.room, p_rules: DEFAULT_RULES, p_categories: [], p_difficulties: [], p_cards: [{ name: 'Mom' }, { name: 'mom' }, { name: 'Dad' }, { name: 'Max', difficulty: 'hard' }] };
    expect((await g[0]!.rpc('update_room', rpc)).poolSize).toBe(3);
    await begin(g);
    expect((await Promise.all(g.map((x) => x.reveal()))).map((r) => r.name).sort()).toEqual(['Dad', 'Max', 'Mom']);
  });
});

describe('timers', () => {
  it('ends the round when time runs out, and pausing stops the clock', async () => {
    const g = await party(2, { roundSeconds: 60 });
    await begin(g);
    await g[0]!.rpc('pause_round', { p_room: g[0]!.room, p_paused: true });
    await sql(`update rooms set paused_at = paused_at - interval '5 minutes', round_ends_at = round_ends_at - interval '5 minutes' where id = $1`, [g[0]!.room]);
    expect((await g[1]!.sync()).status).toBe('paused');
    const s = await g[0]!.rpc('pause_round', { p_room: g[0]!.room, p_paused: false });
    expect(Date.parse(s.roundEndsAt!) - Date.parse(s.serverNow)).toBeGreaterThan(50_000);
    await sql(`update rooms set round_ends_at = now() - interval '1 second' where id = $1`, [g[0]!.room]);
    expect((await g[1]!.sync()).status).toBe('results');
  });
  it('times out one player without stopping the others', async () => {
    const g = await party(2, { playerSeconds: 60 });
    await begin(g);
    await g[0]!.reveal(); await g[1]!.reveal();
    await sql(`update round_players set deadline = now() - interval '1 second' where player_id = $1`, [g[1]!.me.id]);
    await syncAll(g); await syncAll(g);
    expect(g[0]!.state.status).toBe('playing');
    expect(g[0]!.state.players.map((p) => p.round!.status)).toEqual(['revealed', 'out']);
  });
  it('starts the next round by itself when set to', async () => {
    const g = await party(2, { autoAdvance: true });
    await begin(g);
    await g[0]!.act('end_round');
    expect(g[0]!.state.nextRoundAt).not.toBeNull();
    await sql(`update rooms set next_round_at = now() - interval '1 second' where id = $1`, [g[0]!.room]);
    expect(await g[1]!.sync()).toMatchObject({ status: 'playing', roundNumber: 2 });
  });
});

describe('people coming and going', () => {
  it('gives late arrivals someone unique, or asks them to wait', async () => {
    const g = await party(2);
    await begin(g);
    const names = (await Promise.all(g.map((x) => x.reveal()))).map((r) => r.name);
    const late = await Guest.create();
    await late.join(g[0]!.state.code, 'Late');
    expect(names).not.toContain((await late.reveal()).name);
    const h = await party(2, { allowLateJoin: false });
    await begin(h);
    await expect((await Guest.create()).join(h[0]!.state.code, 'Late')).rejects.toThrow('LATE_JOIN_OFF');
  });
  it('keeps your person when you reconnect', async () => {
    const g = await party(2);
    await begin(g);
    const n = (await g[1]!.reveal()).name;
    await offline(g[1]!, 80);
    await g[0]!.sync();
    expect(g[0]!.state.players[1]!.online).toBe(false);
    await g[1]!.join(g[0]!.state.code, 'P1');
    expect((await g[1]!.reveal()).name).toBe(n);
  });
  it('does not wait for someone who has disappeared', async () => {
    const g = await party(3);
    await begin(g);
    await offline(g[2]!, 100);
    for (const x of g.slice(0, 2)) { await x.reveal(); await x.guess(true); }
    expect((await g[0]!.sync()).status).toBe('results');
  });
  it('lets someone leave mid-round without breaking it', async () => {
    const g = await party(3);
    await begin(g);
    for (const x of g.slice(0, 2)) { await x.reveal(); await x.guess(true); }
    await g[2]!.rpc('leave_room', { p_room: g[2]!.room });
    expect((await g[0]!.sync()).status).toBe('results');
    expect(g[0]!.state.players).toHaveLength(2);
  });
  it('survives everyone acting at the same moment', async () => {
    const g = await party(8, { scoring: true });
    for (let r = 0; r < 3; r++) {
      await begin(g);
      await Promise.all(g.map((x) => x.reveal()));
      await Promise.all(g.map((x) => x.guess(true)));
      await syncAll(g);
      expect(g[0]!.state.status).toBe('results');
      expect(g.map((x) => x.me.round!.rank).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    }
    expect(g.reduce((s, x) => s + x.me.score, 0)).toBe(3 * (8 * 10 + 5));
  });
});

describe('live updates', () => {
  it('reaches other players at once, carries no secrets, and is closed to outsiders', async () => {
    const g = await party(2);
    const out = await Guest.create();
    const got: unknown[] = [];
    const listen = async (x: Guest, cb: (p: unknown) => void) => {
      await x.db.realtime.setAuth();
      return new Promise<string>((res) => {
        x.db.channel(`room:${g[0]!.room}`, { config: { private: true } }).on('broadcast', { event: 'changed' }, (m) => cb(m.payload)).subscribe((s) => { if (s !== 'CLOSED') res(s); });
      });
    };
    expect(await listen(g[1]!, (p) => got.push(p))).toBe('SUBSCRIBED');
    expect(await listen(out, () => got.push('LEAK'))).toBe('CHANNEL_ERROR');
    await begin(g);
    await expect.poll(() => got.length, { timeout: 5000 }).toBeGreaterThan(0);
    for (const p of got) expect(Object.keys(p as object).filter((k) => k !== 'id')).toEqual(['v']);
    await Promise.all([g[1]!, out].map((x) => x.db.removeAllChannels()));
  });
});

describe('server and app agree', () => {
  it('on rule definitions', async () => {
    const rows = await sql(`select * from private.rule_defs`);
    expect(rows.map((r) => r.key).sort()).toEqual([...RULE_KEYS].sort());
    for (const r of rows) {
      const d = RULE_DEFS[r.key as keyof typeof RULE_DEFS];
      expect([r.type, r.dflt], r.key).toEqual([d.type, d.default]);
      if (d.type === 'number') expect([r.min, r.max], r.key).toEqual([d.min, d.max]);
      if (d.type === 'enum') expect([...r.options].sort(), r.key).toEqual(d.options.map((o) => o.value).sort());
    }
    for (const bad of [{ roundSeconds: 1.5, guessLimit: '3', roundEnds: 'x', scoring: 1 }, { rounds: 5, hints: false, targetScore: -1 }])
      expect((await sql(`select private.sanitize_rules($1) r`, [JSON.stringify(bad)]))[0].r).toEqual(sanitizeRules(bad));
  });
  it('on scoring', async () => {
    const rules = { ...DEFAULT_RULES, scoring: true, penaltyWrong: 3, penaltySkip: 2 };
    for (const [status, rank, w, s] of [['guessed', 1, 0, 0], ['guessed', 2, 1, 1], ['out', null, 2, 0]] as const) {
      const [r] = await sql(`select private.turn_points($1, jsonb_populate_record(null::public.round_players, $2)) p`, [JSON.stringify(rules), JSON.stringify({ status, rank, wrong_guesses: w, skips: s })]);
      expect(r.p).toBe(turnPoints(rules, { correct: status === 'guessed', rank, wrongGuesses: w, skips: s }));
    }
  });
});
