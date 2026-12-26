import { createClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import { sanitizeConfig } from '../../packages/core/src';
import { begin, Guest, KEY, party, pool, sql, URL } from './helpers';
afterAll(() => pool.end());

const anon = () => createClient(URL, KEY, { auth: { persistSession: false } });
async function account(admin: boolean) {
  const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.auth.signUp({ email: `t${crypto.randomUUID()}@example.com`, password: 'correct horse battery' });
  if (error) throw error;
  if (admin) await sql(`insert into admins (user_id) values ($1)`, [data.user!.id]);
  return db;
}

describe('direct table access', () => {
  it('is closed to players and visitors for every table', async () => {
    const [p] = await party(2);
    const tables = (await sql(`select tablename t from pg_tables where schemaname = 'public'`)).map((r) => r.t as string);
    expect(tables.length).toBeGreaterThan(20);
    for (const t of tables) for (const db of [p!.db, anon()]) {
      const r = await db.from(t).select('*').limit(1);
      expect(r.error !== null || r.data!.length === 0, `${t} readable`).toBe(true);
      const w = await db.from(t).insert({}).select();
      expect(w.error, `${t} writable`).not.toBeNull();
    }
    expect((await sql(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`))).toEqual([]);
  });
  it('cannot change a score, a room or an identity', async () => {
    const [a, b] = await party(2);
    for (const [t, patch, id] of [['room_players', { score: 999 }, b!.me.id], ['rooms', { host_id: b!.me.id }, a!.room], ['app_config', { value: {} }, null]] as const) {
      const r = await b!.db.from(t).update(patch).eq(id ? 'id' : 'key', id ?? 'ads').select();
      expect(r.data ?? [], t).toEqual([]);
    }
    expect((await a!.sync()).players.every((p) => p.score === 0)).toBe(true);
  });
  it('exposes no internal helper through the API', async () => {
    const [p] = await party(2);
    for (const f of ['state', 'pool', 'deal', 'finish_round', 'mark_correct', 'cleanup']) expect((await p!.db.rpc(f, {})).error, f).not.toBeNull();
    expect((await p!.db.schema('private' as never).rpc('cleanup')).error).not.toBeNull();
    const open = await sql(`select p.proname from pg_proc p where p.pronamespace in ('private'::regnamespace) and has_function_privilege('authenticated', p.oid, 'execute')`);
    expect(open.map((r) => r.proname).sort()).toEqual(['can_listen', 'is_admin', 'name_key']);
  });
  it('gives visitors who are not signed in only the public calls', async () => {
    const rows = await sql(`select proname from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')`);
    expect(rows.map((r) => r.proname).sort()).toEqual(['get_campaigns', 'get_identity_deck', 'get_public_config', 'record_ad_event', 'submit_report']);
  });
});

describe('other rooms', () => {
  it('are invisible, even with the room id', async () => {
    const [a] = await party(2), [x] = await party(2);
    await begin([a!]);
    for (const [fn, args] of [['get_room_state', {}], ['reveal_identity', { p_round_id: a!.state.roundId }], ['start_round', { p_round: 1 }], ['remove_player', { p_player: a!.me.id }]] as const)
      await expect(x!.rpc(fn, { p_room: a!.room, ...args }), fn).rejects.toThrow('ROOM_NOT_FOUND');
  });
  it('cannot be reached through a host\'s own room', async () => {
    const [a] = await party(2), [x] = await party(2);
    await expect(x!.rpc('remove_player', { p_room: x!.room, p_player: a!.me.id })).rejects.toThrow('TARGET_NOT_IN_ROOM');
    await expect(x!.rpc('transfer_host', { p_room: x!.room, p_player: a!.me.id })).rejects.toThrow('TARGET_NOT_IN_ROOM');
  });
});

describe('rate limits', () => {
  it('stop room codes from being guessed, counting failures', async () => {
    const g = await Guest.create();
    const r: string[] = [];
    for (let i = 0; i < 18; i++) r.push(await g.join('ZZZZZZ', 'x').then(() => 'ok', (e) => e.message));
    expect(r.filter((m) => m === 'RATE_LIMITED').length).toBeGreaterThanOrEqual(1);
  });
});

describe('expiry and deletion', () => {
  it('clears stale rooms and old guests, and keeps active ones', async () => {
    const [a, b] = await party(2), [c] = await party(2);
    await sql(`update rooms set last_activity_at = now() - interval '7 hours' where id = $1`, [a!.room]);
    await sql(`update auth.users set created_at = now() - interval '40 days', last_sign_in_at = now() - interval '40 days' where id = $1`, [b!.uid]);
    await sql(`update guest_sessions set last_seen_at = now() - interval '40 days' where user_id = $1`, [b!.uid]);
    await sql(`select private.cleanup()`);
    await expect(a!.sync()).rejects.toThrow('ROOM_NOT_FOUND');
    expect(await sql(`select 1 from auth.users where id = $1`, [b!.uid])).toEqual([]);
    expect((await c!.sync()).status).toBe('lobby');
    expect((await sql(`select count(*)::int n from cron.job where jobname = 'podcast-game-cleanup'`))[0].n).toBe(1);
  });
  it('erases everything about a guest on request', async () => {
    const [a, b] = await party(2);
    const code = await b!.rpc<string>('share_deck', { p_name: 'Mine', p_cards: [{ name: 'Me' }] });
    await b!.rpc('delete_my_data');
    expect(await sql(`select 1 from auth.users where id = $1 union all select 1 from room_players where user_id = $1 union all select 1 from shared_decks where owner_id = $1`, [b!.uid])).toEqual([]);
    await expect(a!.rpc('get_shared_deck', { p_code: code })).rejects.toThrow('DECK_NOT_FOUND');
    expect((await a!.sync()).players).toHaveLength(1);
  });
});

describe('shared decks and reports', () => {
  it('shares by code, stores only known fields, and is removed by its owner alone', async () => {
    const [a, b] = await party(2);
    const code = await a!.rpc<string>('share_deck', { p_name: 'Family', p_cards: [{ name: ' Mom ', difficulty: 'zzz', extra: 'x' }] });
    expect(code).toHaveLength(10);
    expect(await b!.rpc('get_shared_deck', { p_code: code.toLowerCase() })).toEqual({ code, name: 'Family', cards: [{ name: 'Mom', difficulty: 'medium', hint: '' }] });
    await b!.db.rpc('unshare_deck', { p_code: code });
    await b!.rpc('get_shared_deck', { p_code: code });
    await a!.db.rpc('unshare_deck', { p_code: code });
    await expect(b!.rpc('get_shared_deck', { p_code: code })).rejects.toThrow('DECK_NOT_FOUND');
    await expect(a!.rpc('share_deck', { p_name: 'X', p_cards: [] })).rejects.toThrow('DECK_INVALID');
    await expect(a!.rpc('share_deck', { p_name: 'X', p_cards: [{ name: 'total bitch' }] })).rejects.toThrow('TEXT_NOT_ALLOWED');
    await a!.rpc('share_deck', { p_name: 'X', p_cards: [{ name: 'Dick Van Dyke' }] });
  });
  it('hides a deck after three different people report it', async () => {
    const g = await party(4);
    const code = await g[0]!.rpc<string>('share_deck', { p_name: 'Bad', p_cards: [{ name: 'Someone' }] });
    const report = (x: Guest) => x.db.rpc('submit_report', { p_kind: 'deck', p_target: code, p_content: 'Bad', p_reason: 'offensive' });
    await report(g[1]!); await report(g[1]!); await report(g[2]!);
    await g[3]!.rpc('get_shared_deck', { p_code: code });
    await report(g[3]!);
    await expect(g[3]!.rpc('get_shared_deck', { p_code: code })).rejects.toThrow('DECK_NOT_FOUND');
  });
  it('records the real nickname, only for people in your room', async () => {
    const [a, b] = await party(2), [x] = await party(2);
    const args = { p_kind: 'player', p_target: b!.me.id, p_content: 'made up', p_reason: 'harassment' };
    expect((await a!.db.rpc('submit_report', args)).error).toBeNull();
    expect((await sql(`select content from reports where target_id = $1`, [b!.me.id])).map((r) => r.content)).toEqual(['P1']);
    expect((await x!.db.rpc('submit_report', args)).error?.message).toBe('TARGET_NOT_IN_ROOM');
  });
});

describe('administration', () => {
  it('is closed to ordinary accounts and to an admin who skipped two-step verification', async () => {
    const user = await account(false), admin = await account(true);
    const row = { sponsor: 'X', kind: 'image', media_url: 'https://e.com/a.png', placements: ['game_over'] };
    expect((await user.from('ad_campaigns').insert(row)).error).not.toBeNull();
    expect((await admin.from('ad_campaigns').insert(row)).error).toBeNull();
    const { data } = await admin.auth.getUser();
    await sql(`insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at) values (gen_random_uuid(), $1, 'totp', 'verified', now(), now())`, [data.user!.id]);
    expect((await admin.from('ad_campaigns').insert(row)).error).not.toBeNull();
    expect((await admin.from('ad_campaigns').select('*')).data).toEqual([]);
  });
  it('runs campaigns only when approved, live and in date, and counts each showing once', async () => {
    const admin = await account(true), pub = anon();
    const base = { sponsor: `S${crypto.randomUUID().slice(0, 8)}`, kind: 'video', media_url: 'https://e.com/a.mp4', seconds: 15, placements: ['game_over'] };
    expect((await admin.from('ad_campaigns').insert({ ...base, status: 'live' })).error).not.toBeNull();
    const { data: c } = await admin.from('ad_campaigns').insert({ ...base, status: 'live', approved: true }).select().single();
    const live = async () => ((await pub.rpc('get_campaigns')).data as { id: string }[]).some((x) => x.id === c.id);
    expect(await live()).toBe(true);
    const e = crypto.randomUUID(), ev = (kind: string, id = e) => pub.rpc('record_ad_event', { p_campaign: c.id, p_placement: 'game_over', p_kind: kind, p_event: id });
    for (const k of ['impression', 'impression', 'complete', 'complete', 'click']) await ev(k);
    await ev('click', crypto.randomUUID());
    expect((await admin.from('ad_stats_daily').select('impressions, completes, clicks').eq('campaign_id', c.id)).data).toEqual([{ impressions: 1, completes: 1, clicks: 1 }]);
    await admin.from('ad_campaigns').update({ status: 'paused' }).eq('id', c.id);
    expect(await live()).toBe(false);
    await admin.from('ad_campaigns').update({ status: 'live', starts_at: '2020-01-01', ends_at: '2020-02-01' }).eq('id', c.id);
    expect(await live()).toBe(false);
  });
  it('publishes settings and content to phones and keeps an audit trail', async () => {
    const admin = await account(true), pub = anon();
    const v = async () => sanitizeConfig((await pub.rpc('get_public_config')).data);
    const before = (await v()).identityVersion;
    const id = `test-${crypto.randomUUID().slice(0, 8)}`;
    expect((await admin.from('identities').insert({ id, name: id, difficulty: 'easy' })).error).toBeNull();
    expect((await v()).identityVersion).toBeGreaterThan(before);
    const deck = (await pub.rpc('get_identity_deck')).data as { identities: { id: string; cats: string[] }[] };
    expect(deck.identities.length).toBeGreaterThan(2000);
    await admin.from('identities').delete().eq('id', id);
    expect((await admin.from('audit_log').select('action').eq('entity_id', id)).data).toHaveLength(2);
  });
  it('keeps the sponsor file store read-only for players', async () => {
    const g = await Guest.create();
    const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
    expect((await g.db.storage.from('sponsor').upload(`x${Date.now()}.png`, png)).error).not.toBeNull();
    const admin = await account(true);
    expect((await admin.storage.from('sponsor').upload(`x${Date.now()}.png`, png)).error).toBeNull();
  });
});
