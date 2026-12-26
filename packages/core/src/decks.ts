import { nameKey } from './pool';
import type { Deck, DeckCard, Difficulty } from './types';

export const DECK_LIMITS = { cards: 500, nameLength: 40, cardLength: 60, hintLength: 120, importBytes: 200_000 };

const DIFF_WORDS: Record<string, Difficulty> = { e: 'easy', easy: 'easy', m: 'medium', medium: 'medium', h: 'hard', hard: 'hard' };

/** Removes control and invisible formatting characters, collapses spaces and trims to a length. */
export function cleanText(s: string, max: number): string {
  // ZWJ/ZWNJ are kept: some scripts and emoji need them.
  return Array.from(s.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim())
    .slice(0, max)
    .join('')
    .trim();
}

/** Minimal RFC 4180 reader: quoted fields, doubled quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field.trim() === '') { quoted = true; field = ''; }
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export interface ParsedCard { name: string; difficulty?: Difficulty; hint?: string }

/**
 * Reads pasted text, .txt or .csv.
 * - One name per line is always accepted, with bullets and numbering stripped.
 * - A single line with several commas is treated as a list of names.
 * - Several lines with commas are CSV: name, difficulty, hint. A header row is skipped.
 */
export function parseNames(text: string): ParsedCard[] {
  const src = text.slice(0, DECK_LIMITS.importBytes).replace(/^\ufeff/, '');
  const lines = src.split(/\r\n|\r|\n/).filter((l) => l.trim());
  let parsed: ParsedCard[];
  if (lines.length === 1 && !src.includes('"') && src.includes(',')) {
    const parts = src.split(',').map((p) => p.trim());
    const asRow = parts.length <= 3 && DIFF_WORDS[(parts[1] ?? '').toLowerCase()];
    parsed = asRow ? [{ name: parts[0]!, difficulty: asRow, hint: parts[2] }] : parts.map((name) => ({ name }));
  } else {
    let rows = parseCsv(src);
    const head = rows[0]?.map((c) => c.trim().toLowerCase());
    if (head && ['name', 'names', 'person'].includes(head[0] ?? '')) rows = rows.slice(1);
    parsed = rows.map((r) => {
      const name = (r[0] ?? '').replace(/^\s*(?:[-*\u2022]\s+|\d{1,3}[.)]\s+)/, '');
      const difficulty = DIFF_WORDS[(r[1] ?? '').trim().toLowerCase()];
      // "Smith, John" style second columns that are not a difficulty become the hint.
      const hint = r[2]?.trim() || (!difficulty ? r[1]?.trim() : '') || undefined;
      return { name, difficulty, hint };
    });
  }
  return parsed
    .map((p) => ({ ...p, name: cleanText(p.name, DECK_LIMITS.cardLength), hint: p.hint ? cleanText(p.hint, DECK_LIMITS.hintLength) : undefined }))
    .filter((p) => nameKey(p.name) !== '');
}

export interface AddResult { deck: Deck; added: number; duplicates: number; overLimit: number }
type Ids = () => string;

export function createDeck(name: string, newId: Ids, now: number): Deck {
  return { id: newId(), name: cleanText(name, DECK_LIMITS.nameLength) || 'My deck', cards: [], createdAt: now, updatedAt: now };
}

export function addCards(deck: Deck, cards: readonly ParsedCard[], fallback: Difficulty, newId: Ids, now: number): AddResult {
  const seen = new Set(deck.cards.map((c) => nameKey(c.name)));
  const out: DeckCard[] = deck.cards.slice();
  let duplicates = 0;
  let overLimit = 0;
  for (const c of cards) {
    const name = cleanText(c.name, DECK_LIMITS.cardLength);
    const key = nameKey(name);
    if (!key) continue;
    if (seen.has(key)) { duplicates++; continue; }
    if (out.length >= DECK_LIMITS.cards) { overLimit++; continue; }
    seen.add(key);
    out.push({ id: newId(), name, difficulty: c.difficulty ?? fallback, ...(c.hint ? { hint: c.hint } : {}) });
  }
  const added = out.length - deck.cards.length;
  return { deck: added ? { ...deck, cards: out, updatedAt: now } : deck, added, duplicates, overLimit };
}

export function updateCard(deck: Deck, cardId: string, patch: Partial<Omit<DeckCard, 'id'>>, now: number): Deck {
  const name = patch.name === undefined ? undefined : cleanText(patch.name, DECK_LIMITS.cardLength);
  if (name !== undefined) {
    if (!nameKey(name)) throw new Error('EMPTY_NAME');
    if (deck.cards.some((c) => c.id !== cardId && nameKey(c.name) === nameKey(name))) throw new Error('DUPLICATE_NAME');
  }
  return {
    ...deck, updatedAt: now,
    cards: deck.cards.map((c) => (c.id === cardId ? { ...c, ...patch, name: name ?? c.name } : c)),
  };
}

export function removeCard(deck: Deck, cardId: string, now: number): Deck {
  return { ...deck, cards: deck.cards.filter((c) => c.id !== cardId), updatedAt: now };
}

export function duplicateDeck(deck: Deck, newId: Ids, now: number): Deck {
  return {
    id: newId(), name: cleanText(`${deck.name} copy`, DECK_LIMITS.nameLength), createdAt: now, updatedAt: now,
    cards: deck.cards.map((c) => ({ ...c, id: newId() })),
  };
}

export function combineDecks(decks: readonly Deck[], name: string, newId: Ids, now: number): AddResult {
  return addCards(createDeck(name, newId, now), decks.flatMap((d) => d.cards), 'medium', newId, now);
}

const csvField = (s: string) => {
  // A leading = + - @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function deckToCsv(deck: Deck): string {
  return ['name,difficulty,hint', ...deck.cards.map((c) => [c.name, c.difficulty, c.hint ?? ''].map(csvField).join(','))].join('\n') + '\n';
}

export const BACKUP_KIND = 'podcast-game-decks';

export function decksToBackup(decks: readonly Deck[]): string {
  return JSON.stringify({
    kind: BACKUP_KIND, version: 1,
    decks: decks.map((d) => ({ name: d.name, cards: d.cards.map(({ name, difficulty, hint }) => ({ name, difficulty, hint })) })),
  }, null, 2);
}

/** Reads a backup file or a shared-deck payload. Everything in it is treated as untrusted. */
export function decksFromBackup(text: string, newId: Ids, now: number): Deck[] {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('NOT_A_BACKUP'); }
  const d = data as { kind?: unknown; decks?: unknown };
  if (d?.kind !== BACKUP_KIND || !Array.isArray(d.decks)) throw new Error('NOT_A_BACKUP');
  return d.decks.slice(0, 100).map((raw) => deckFromUntrusted(raw, newId, now));
}

export function deckFromUntrusted(raw: unknown, newId: Ids, now: number): Deck {
  const r = (raw ?? {}) as { name?: unknown; cards?: unknown };
  const cards: ParsedCard[] = (Array.isArray(r.cards) ? r.cards : []).flatMap((c: unknown) => {
    const x = (c ?? {}) as Record<string, unknown>;
    if (typeof x.name !== 'string') return [];
    return [{
      name: x.name,
      difficulty: typeof x.difficulty === 'string' ? DIFF_WORDS[x.difficulty] : undefined,
      hint: typeof x.hint === 'string' && x.hint ? cleanText(x.hint, DECK_LIMITS.hintLength) : undefined,
    }];
  });
  return addCards(createDeck(typeof r.name === 'string' ? r.name : '', newId, now), cards, 'medium', newId, now).deck;
}
