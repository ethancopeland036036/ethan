import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { hasBackend, OWNER } from '@/config/owner';
import { ROOM_ERRORS } from '@tpg/core';
import { secureStorage } from './secureStorage';

const TIMEOUT_MS = 10_000;

/** Every request gives up after ten seconds, so no spinner can run forever. */
const timedFetch: typeof fetch = async (input, init) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
};

let client: SupabaseClient | null = null;
export function backend(): SupabaseClient {
  if (!hasBackend) throw new BackendError('NOT_CONFIGURED');
  client ??= createClient(OWNER.supabaseUrl, OWNER.supabaseKey, {
    auth: { storage: secureStorage, storageKey: 'session', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    global: { fetch: timedFetch },
  });
  return client;
}

export class BackendError extends Error {
  constructor(readonly code: string) { super(code); }
  /** True when the server answered; false when it could not be reached. */
  get known(): boolean { return this.code in ROOM_ERRORS; }
}

let signingIn: Promise<string> | null = null;
/** Anonymous guest session. Created the first time an online feature is used, never before. */
export function ensureGuest(): Promise<string> {
  signingIn ??= (async () => {
    const auth = backend().auth;
    const { data } = await auth.getSession();
    if (data.session) return data.session.user.id;
    const r = await auth.signInAnonymously();
    if (r.error || !r.data.user) throw new BackendError(r.error?.status === 429 ? 'RATE_LIMITED' : 'NETWORK');
    return r.data.user.id;
  })().finally(() => { signingIn = null; });
  return signingIn;
}

async function call<T>(fn: string, args: Record<string, unknown>): Promise<{ data?: T; code?: string; authProblem?: boolean }> {
  const { data, error, status } = await backend().rpc(fn, args);
  if (!error) {
    const code = data && typeof data === 'object' && !Array.isArray(data) ? (data as { error?: string }).error : undefined;
    return code ? { code } : { data: data as T };
  }
  // 23503: the guest account behind this session was deleted after a long absence.
  if (status === 401 || error.message === 'NOT_SIGNED_IN' || error.code === '23503') return { authProblem: true, code: 'NETWORK' };
  return { code: error.code === 'P0001' ? error.message : 'NETWORK' };
}

/** Calls a server function as a guest. Throws BackendError with a stable code. */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  await ensureGuest();
  let r = await call<T>(fn, args);
  if (r.authProblem) {
    await backend().auth.signOut({ scope: 'local' });
    await ensureGuest();
    r = await call<T>(fn, args);
  }
  if (r.code) throw new BackendError(r.code);
  return r.data as T;
}

/** Calls a public function without creating a guest session. */
export async function publicRpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const r = await call<T>(fn, args);
  if (r.code) throw new BackendError(r.code);
  return r.data as T;
}
