import { createClient } from '@supabase/supabase-js';

export const configured = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_KEY);
export const db = createClient(import.meta.env.VITE_SUPABASE_URL || 'http://localhost', import.meta.env.VITE_SUPABASE_KEY || 'missing', {
  // Signing in lasts for this browser tab only.
  auth: { storage: window.sessionStorage, storageKey: 'tpg.admin', detectSessionInUrl: false },
});

/** Unwraps a Supabase result, turning database messages into something readable. */
export async function ok<T>(q: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await q;
  if (error) {
    if (error.code === '23505') throw new Error('That already exists.');
    if (error.code === '42501') throw new Error('You are not allowed to do that. Sign in again.');
    if (error.code === '23514') throw new Error('One of the values is not allowed. Check the form.');
    throw new Error(error.message);
  }
  return data as NonNullable<T>;
}

export interface Campaign {
  id: string; sponsor: string; headline: string; kind: 'image' | 'video'; media_url: string; click_url: string | null; seconds: number; weight: number;
  placements: string[]; status: 'draft' | 'live' | 'paused' | 'removed'; approved: boolean; starts_at: string; ends_at: string | null; created_at: string;
}
export interface Stat { campaign_id: string; day: string; placement: string; impressions: number; completes: number; clicks: number }
export interface Report { id: string; kind: 'player' | 'card' | 'deck' | 'ad'; target_id: string | null; content: string; reason: string; details: string; status: 'open' | 'actioned' | 'dismissed'; created_at: string }
export interface Category { id: string; label: string; grp: string; sort: number; includes: string[]; active: boolean }
export interface Identity {
  id: string; name: string; difficulty: 'easy' | 'medium' | 'hard'; decades: number[]; hint: string; image_url: string | null; image_credit: string | null; active: boolean;
  identity_categories: { category_id: string }[];
}
