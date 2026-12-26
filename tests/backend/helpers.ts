import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
import { DEFAULT_RULES, type RoomState, type Rules } from '../../packages/core/src';

// Defaults are the fixed, public keys every local Supabase stack uses. Never point this at production.
export const URL = process.env.TEST_SUPABASE_URL ?? 'http://127.0.0.1:54321';
export const KEY = process.env.TEST_SUPABASE_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const DB = process.env.TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

export const pool = new pg.Pool({ connectionString: DB, max: 3 });
export const sql = async <T extends pg.QueryResultRow = any>(q: string, args: unknown[] = []) => (await pool.query<T>(q, args)).rows;

export class Guest {
  room = '';
  state!: RoomState;
  constructor(readonly db: SupabaseClient, readonly uid: string) {}
  static async create(): Promise<Guest> {
    const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.auth.signInAnonymously();
    if (error) throw error;
    return new Guest(db, data.user!.id);
  }
  /** Calls a function; database error codes and {error} results both become rejections. */
  async rpc<T = RoomState>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    if (data?.players) { this.state = data; this.room = data.id; }
    return data as T;
  }
  create(nick: string, rules: Partial<Rules> = {}, cats = ['mixed'], diffs: string[] = [], cards: unknown = null) {
    return this.rpc('create_room', { p_nickname: nick, p_rules: { ...DEFAULT_RULES, ...rules }, p_categories: cats, p_difficulties: diffs, p_cards: cards });
  }
  join(code: string, nick: string) { return this.rpc('join_room', { p_code: code, p_nickname: nick }); }
  sync() { return this.rpc('get_room_state', { p_room: this.room }); }
  start() { return this.rpc('start_round', { p_room: this.room, p_round: this.state.roundNumber }); }
  act<T = RoomState>(fn: string, args: Record<string, unknown> = {}) { return this.rpc<T>(fn, { p_room: this.room, p_round_id: this.state.roundId, ...args }); }
  reveal() { return this.act<{ name: string; skips: number }>('reveal_identity'); }
  guess(correct: boolean, action = crypto.randomUUID()) { return this.act('submit_guess', { p_correct: correct, p_action: action }); }
  get me() { return this.state.players.find((p) => p.isMe)!; }
}

/** A room with `n` players in the lobby; the first is host. */
export async function party(n: number, rules: Partial<Rules> = {}, cats?: string[], diffs?: string[], cards?: unknown): Promise<Guest[]> {
  const g = await Promise.all(Array.from({ length: n }, () => Guest.create()));
  await g[0]!.create('P0', rules, cats, diffs, cards);
  for (let i = 1; i < n; i++) await g[i]!.join(g[0]!.state.code, `P${i}`);
  await g[0]!.sync();
  return g;
}
export const syncAll = (g: Guest[]) => Promise.all(g.map((x) => x.sync()));
export async function begin(g: Guest[]) { await g[0]!.start(); await syncAll(g); }
