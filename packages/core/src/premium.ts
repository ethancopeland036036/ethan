import type { PremiumFeature, PublicConfig } from './config';

export interface Entitlement {
  active: boolean;
  productId: string | null;
  /** null for a one-time purchase. */
  expiresAt: number | null;
  verifiedAt: number;
}
export const NO_ENTITLEMENT: Entitlement = { active: false, productId: null, expiresAt: null, verifiedAt: 0 };

/** How long a verified subscription keeps working offline past its expiry (store grace periods). */
const OFFLINE_GRACE_MS = 3 * 86_400_000;

/** Offline check against the last store-verified result. One-time purchases never lapse offline. */
export function isPremium(e: Entitlement, now: number): boolean {
  return e.active && (e.expiresAt === null || now < e.expiresAt + OFFLINE_GRACE_MS);
}

export function hasFeature(f: PremiumFeature, cfg: PublicConfig, premium: boolean): boolean {
  return premium || !cfg.premium[f];
}

export interface StoreProduct { id: string; title: string; price: string; kind: 'lifetime' | 'subscription' }
export type PurchaseResult = 'purchased' | 'cancelled' | 'pending' | 'failed';

/** What the app needs from a billing SDK. RevenueCat implements it; tests use a fake. */
export interface Billing {
  available: boolean;
  products(): Promise<StoreProduct[]>;
  purchase(productId: string): Promise<{ result: PurchaseResult; entitlement?: Entitlement }>;
  restore(): Promise<Entitlement>;
  refresh(): Promise<Entitlement>;
}

/**
 * Applies a fresh answer from the store. A verified "not active" (refund, expiry) removes Premium;
 * a failed lookup keeps the cached value so paying players are never locked out while offline.
 */
export async function refreshEntitlement(billing: Billing, cached: Entitlement): Promise<Entitlement> {
  if (!billing.available) return cached;
  try { return await billing.refresh(); } catch { return cached; }
}

export async function restorePurchases(billing: Billing, cached: Entitlement): Promise<{ status: 'restored' | 'none' | 'failed'; entitlement: Entitlement }> {
  if (!billing.available) return { status: 'failed', entitlement: cached };
  try {
    const e = await billing.restore();
    return { status: e.active ? 'restored' : 'none', entitlement: e };
  } catch {
    return { status: 'failed', entitlement: cached };
  }
}
