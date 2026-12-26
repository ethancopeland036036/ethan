import { randomInt, shuffle, type Rng } from './random';
import type { Card, Category, ContentSelection, Deck, Identity } from './types';

/** "LeBron  James" and "lebron james" are the same person for duplicate checks. */
export function nameKey(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Expands aggregates to direct category ids. Unknown ids are dropped. */
export function resolveCategories(ids: readonly string[], categories: readonly Category[]): Set<string> {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const out = new Set<string>();
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const c = byId.get(id);
    if (!c) return;
    out.add(id);
    c.includes?.forEach(visit);
  };
  ids.forEach(visit);
  return out;
}

/**
 * Selects or clears a category the way ticking boxes should feel: clearing NBA while "Mixed" is on
 * leaves everything except the NBA, and ticking the last missing sport turns "All athletes" on.
 */
export function toggleCategory(selected: readonly string[], id: string, categories: readonly Category[]): string[] {
  const now = resolveCategories(selected, categories);
  const branch = resolveCategories([id], categories);
  if (now.has(id)) {
    branch.forEach((b) => now.delete(b));
    for (const c of categories) if (c.includes && [...resolveCategories([c.id], categories)].some((x) => branch.has(x))) now.delete(c.id);
  } else {
    branch.forEach((b) => now.add(b));
    for (const c of categories) {
      if (c.includes && !now.has(c.id) && [...resolveCategories([c.id], categories)].every((x) => x === c.id || now.has(x) || categories.find((k) => k.id === x)?.includes)) now.add(c.id);
    }
  }
  return categories.filter((c) => now.has(c.id)).map((c) => c.id);
}

/** Short label for a selection: whole groups are named once instead of listing every member. */
export function describeCategories(selected: readonly string[], categories: readonly Category[]): string {
  const now = resolveCategories(selected, categories);
  const covered = new Set<string>();
  const labels: string[] = [];
  for (const c of [...categories].sort((a, b) => (b.includes ? resolveCategories([b.id], categories).size : 0) - (a.includes ? resolveCategories([a.id], categories).size : 0))) {
    if (!now.has(c.id) || covered.has(c.id)) continue;
    resolveCategories([c.id], categories).forEach((x) => covered.add(x));
    labels.push(c.label);
  }
  return labels.length <= 3 ? labels.join(', ') : `${labels.slice(0, 2).join(', ')} and ${labels.length - 2} more`;
}

function decadeCategory(decade: number): string {
  return `d${decade}`;
}

export function matchesCategories(identity: Identity, wanted: Set<string>): boolean {
  return (
    identity.cats.some((c) => wanted.has(c)) || identity.decades.some((d) => wanted.has(decadeCategory(d)))
  );
}

export function identityToCard(i: Identity): Card {
  return { key: nameKey(i.name), name: i.name, difficulty: i.difficulty, hint: i.hint, image: i.image, source: 'identity', cats: i.cats };
}

/** Every distinct card a selection can produce. An empty difficulty list means "Mixed". */
export function buildPool(
  selection: ContentSelection,
  identities: readonly Identity[],
  categories: readonly Category[],
  decks: readonly Deck[],
): Card[] {
  const wanted = resolveCategories(selection.categoryIds, categories);
  const diffs = new Set(selection.difficulties);
  const okDiff = (d: Card['difficulty']) => diffs.size === 0 || diffs.has(d);
  const pool = new Map<string, Card>();

  for (const deckId of selection.deckIds) {
    const deck = decks.find((d) => d.id === deckId);
    if (!deck) continue;
    for (const c of deck.cards) {
      const key = nameKey(c.name);
      if (!key || !okDiff(c.difficulty) || pool.has(key)) continue;
      pool.set(key, { key, name: c.name, difficulty: c.difficulty, hint: c.hint ?? '', source: 'deck', cats: [] });
    }
  }
  if (wanted.size > 0) {
    for (const i of identities) {
      if (!okDiff(i.difficulty) || !matchesCategories(i, wanted)) continue;
      const card = identityToCard(i);
      if (!pool.has(card.key)) pool.set(card.key, card);
    }
  }
  return [...pool.values()];
}

/** Random card not in `used`. Falls back to the whole pool once everything has been seen. */
export function drawCard(
  pool: readonly Card[],
  used: ReadonlySet<string>,
  rng: Rng,
  current?: string,
): { card: Card; recycled: boolean } | null {
  if (pool.length === 0) return null;
  let candidates = pool.filter((c) => !used.has(c.key) && c.key !== current);
  const recycled = candidates.length === 0;
  if (recycled) candidates = pool.filter((c) => c.key !== current);
  if (candidates.length === 0) candidates = pool.slice();
  return { card: candidates[randomInt(rng, candidates.length)]!, recycled };
}

/** One distinct card per player, or null when the pool is too small. */
export function assignUnique(
  playerIds: readonly string[],
  pool: readonly Card[],
  used: ReadonlySet<string>,
  rng: Rng,
): Map<string, Card> | null {
  const fresh = pool.filter((c) => !used.has(c.key));
  if (fresh.length < playerIds.length) return null;
  const picked = shuffle(fresh, rng);
  return new Map(playerIds.map((p, i) => [p, picked[i]!]));
}
