import { describe, expect, it } from 'vitest';
import metrics from '../../apps/mobile/src/features/display/fontMetrics.json';
import data from '../../packages/identities/generated/identities.json';
import {
  addCards, applyStat, assignUnique, buildLink, buildPool, combineDecks, createDeck, deckToCsv, decksFromBackup, decksToBackup,
  DEFAULT_CONFIG, DEFAULT_RULES, describeRules, drawCard, duplicateDeck, EMPTY_STATS, fitText, nameKey, parseInvite, parseNames, removeCard,
  describeCategories, resolveCategories, toggleCategory, sanitizeConfig, sanitizeRules, seededRng, textWidth, turnPoints, updateCard, versionLess, type Category, type Identity,
} from '../../packages/core/src';

const cats = data.categories as Category[];
const ids = data.identities as Identity[];
let n = 0;
const newId = () => `id${++n}`;
const sel = (categoryIds: string[], difficulties: Identity['difficulty'][] = [], deckIds: string[] = []) => ({ categoryIds, difficulties, deckIds });

describe('identity database', () => {
  it('has at least 2,000 distinct people with valid categories', () => {
    expect(ids.length).toBeGreaterThanOrEqual(2000);
    expect(new Set(ids.map((i) => nameKey(i.name))).size).toBe(ids.length);
    const known = new Set(cats.map((c) => c.id));
    expect(ids.filter((i) => i.cats.length === 0 || i.cats.some((c) => !known.has(c)))).toEqual([]);
  });
  it('can fill a 20 player room from every category', () => {
    for (const c of cats) expect(buildPool(sel([c.id]), ids, cats, []).length, c.id).toBeGreaterThanOrEqual(20);
  });
  it('has easy people in every category', () => {
    for (const c of cats) expect(buildPool(sel([c.id], ['easy']), ids, cats, []).length, c.id).toBeGreaterThanOrEqual(5);
  });
});

describe('filtering', () => {
  it('returns only people in the chosen categories and difficulties', () => {
    const byKey = new Map(ids.map((i) => [nameKey(i.name), i]));
    for (const c of buildPool(sel(['nba', 'rappers'], ['easy', 'hard']), ids, cats, [])) {
      const i = byKey.get(c.key)!;
      expect(i.cats.includes('nba') || i.cats.includes('rappers')).toBe(true);
      expect(i.difficulty).not.toBe('medium');
    }
  });
  it('expands aggregates and survives cycles and unknown ids', () => {
    expect(resolveCategories(['all_athletes', 'nope'], cats)).toContain('tennis');
    const loop = [{ id: 'a', label: '', group: '', includes: ['b'] }, { id: 'b', label: '', group: '', includes: ['a'] }];
    expect([...resolveCategories(['a'], loop)]).toEqual(['a', 'b']);
  });
  it('filters by decade', () => {
    const names = buildPool(sel(['d1990']), ids, cats, []).map((c) => c.name);
    expect(names).toContain('Michael Jordan');
    expect(names).not.toContain('Abraham Lincoln');
  });
  it('mixed covers every identity', () => expect(buildPool(sel(['mixed']), ids, cats, []).length).toBe(ids.length));
  it('unticks one category out of Mixed and ticks it back', () => {
    const all = toggleCategory([], 'mixed', cats);
    const noNba = toggleCategory(all, 'nba', cats);
    expect(noNba).not.toContain('mixed');
    expect(noNba).not.toContain('all_athletes');
    expect(noNba).toEqual(expect.arrayContaining(['nfl', 'all_musicians', 'rappers', 'disney']));
    expect(toggleCategory(noNba, 'nba', cats)).toContain('mixed');
    expect(toggleCategory(toggleCategory([], 'nba', cats), 'nba', cats)).toEqual([]);
    expect(describeCategories(all, cats)).toBe('Mixed');
    expect(describeCategories(['nba', 'pop'], cats)).toBe('NBA, Pop singers');
    expect(describeCategories(toggleCategory([], 'all_athletes', cats), cats)).toBe('All athletes');
  });
  it('is empty when nothing is chosen', () => expect(buildPool(sel([]), ids, cats, [])).toEqual([]));
  it('lists a person once when a deck repeats a built-in name', () => {
    const deck = addCards(createDeck('D', newId, 0), [{ name: 'lebron  JAMES' }, { name: 'Aunt Carol' }], 'medium', newId, 0).deck;
    const pool = buildPool(sel(['nba'], [], [deck.id]), ids, cats, [deck]);
    expect(pool.filter((c) => c.key === 'lebron james')).toHaveLength(1);
    expect(pool.some((c) => c.name === 'Aunt Carol')).toBe(true);
  });
});

describe('random identities', () => {
  const pool = buildPool(sel(['nba']), ids, cats, []);
  it('never repeats until everyone has been seen', () => {
    const rng = seededRng(1), used = new Set<string>();
    for (let i = 0; i < pool.length; i++) {
      const d = drawCard(pool, used, rng)!;
      expect(used.has(d.card.key)).toBe(false);
      expect(d.recycled).toBe(false);
      used.add(d.card.key);
    }
    expect(drawCard(pool, used, rng)!.recycled).toBe(true);
  });
  it('gives every player someone different, thousands of times', () => {
    const rng = seededRng(7), players = Array.from({ length: 20 }, (_, i) => `p${i}`);
    for (let r = 0; r < 2000; r++) expect(new Set([...assignUnique(players, pool, new Set(), rng)!.values()].map((c) => c.key)).size).toBe(20);
  });
  it('refuses rather than duplicating when the pool is too small', () => expect(assignUnique(['a', 'b', 'c'], pool.slice(0, 2), new Set(), seededRng(1))).toBeNull());
  it('is spread evenly', () => {
    const rng = seededRng(3), hits = new Map<string, number>(), small = pool.slice(0, 10);
    for (let i = 0; i < 10000; i++) { const k = drawCard(small, new Set(), rng)!.card.key; hits.set(k, (hits.get(k) ?? 0) + 1); }
    for (const v of hits.values()) expect(v).toBeGreaterThan(850);
  });
  it('handles an empty pool', () => expect(drawCard([], new Set(), seededRng(1))).toBeNull());
});

describe('custom decks', () => {
  it('reads pasted lists, bullets, numbering and single-line commas', () => {
    expect(parseNames('1. Mom\n2) Uncle Joe\n- Grandma\n\n• Max').map((c) => c.name)).toEqual(['Mom', 'Uncle Joe', 'Grandma', 'Max']);
    expect(parseNames('Mom, Dad, Uncle Joe').map((c) => c.name)).toEqual(['Mom', 'Dad', 'Uncle Joe']);
  });
  it('keeps names that start with a number', () => expect(parseNames('50 Cent\n21 Savage').map((c) => c.name)).toEqual(['50 Cent', '21 Savage']));
  it('reads CSV with a header, quotes and difficulty', () => {
    expect(parseNames('name,difficulty,hint\r\n"Smith, John",hard,"Says ""hi"""\r\nAnna,E,')).toEqual([
      { name: 'Smith, John', difficulty: 'hard', hint: 'Says "hi"' }, { name: 'Anna', difficulty: 'easy', hint: undefined },
    ]);
  });
  it('adds, edits, removes and rejects duplicates', () => {
    let d = createDeck('  Family  ', newId, 1);
    expect(d.name).toBe('Family');
    const r = addCards(d, [{ name: 'Mom' }, { name: 'MOM' }, { name: 'Dad', difficulty: 'hard' }], 'easy', newId, 2);
    expect(r).toMatchObject({ added: 2, duplicates: 1 });
    d = updateCard(r.deck, r.deck.cards[0]!.id, { name: 'Mama', difficulty: 'medium' }, 3);
    expect(d.cards[0]).toMatchObject({ name: 'Mama', difficulty: 'medium' });
    expect(() => updateCard(d, d.cards[0]!.id, { name: 'dad' }, 4)).toThrow('DUPLICATE_NAME');
    expect(() => updateCard(d, d.cards[0]!.id, { name: '  ' }, 4)).toThrow('EMPTY_NAME');
    expect(removeCard(d, d.cards[0]!.id, 5).cards.map((c) => c.name)).toEqual(['Dad']);
  });
  it('stops at the size limit', () => {
    const many = Array.from({ length: 520 }, (_, i) => ({ name: `Person ${i}` }));
    expect(addCards(createDeck('Big', newId, 0), many, 'easy', newId, 0)).toMatchObject({ added: 500, overLimit: 20 });
  });
  it('duplicates and combines', () => {
    const a = addCards(createDeck('A', newId, 0), [{ name: 'X' }, { name: 'Y' }], 'easy', newId, 0).deck;
    const b = addCards(createDeck('B', newId, 0), [{ name: 'y' }, { name: 'Z' }], 'easy', newId, 0).deck;
    expect(duplicateDeck(a, newId, 1)).toMatchObject({ name: 'A copy' });
    expect(duplicateDeck(a, newId, 1).id).not.toBe(a.id);
    expect(combineDecks([a, b], 'AB', newId, 1).deck.cards.map((c) => c.name)).toEqual(['X', 'Y', 'Z']);
  });
  it('round-trips through CSV and backup files', () => {
    const d = addCards(createDeck('Trip', newId, 0), [{ name: 'Smith, "J"', difficulty: 'hard', hint: 'Boss' }, { name: 'Élodie' }], 'easy', newId, 0).deck;
    const plain = d.cards.map(({ name, difficulty, hint }) => ({ name, difficulty, hint }));
    expect(parseNames(deckToCsv(d))).toEqual(plain);
    expect(decksFromBackup(decksToBackup([d]), newId, 0)[0]!.cards.map(({ name, difficulty, hint }) => ({ name, difficulty, hint }))).toEqual(plain);
  });
  it('rejects files that are not backups and drops junk', () => {
    expect(() => decksFromBackup('hello', newId, 0)).toThrow('NOT_A_BACKUP');
    expect(() => decksFromBackup('{"kind":"other"}', newId, 0)).toThrow('NOT_A_BACKUP');
    expect(decksFromBackup('{"kind":"podcast-game-decks","decks":[{"name":5,"cards":[null,{"name":7},{"name":"Ok","difficulty":"zzz"}]}]}', newId, 0)[0])
      .toMatchObject({ name: 'My deck', cards: [{ name: 'Ok', difficulty: 'medium' }] });
  });
  it('protects spreadsheets from formulas in exported names', () => {
    const d = addCards(createDeck('F', newId, 0), [{ name: '=1+1' }], 'easy', newId, 0).deck;
    expect(deckToCsv(d)).toContain("'=1+1");
  });
});

describe('rules', () => {
  it('defaults to the simple game', () => expect(DEFAULT_RULES).toMatchObject({ roundSeconds: 0, playerSeconds: 0, questionLimit: 0, guessLimit: 0, turnRotation: false, scoring: false }));
  it('repairs bad values and drops unknown ones', () => {
    const r = sanitizeRules({ roundSeconds: 99999, guessLimit: 3, roundEnds: 'never', hints: 'yes', evil: 1 });
    expect(r).toMatchObject({ roundSeconds: 0, guessLimit: 3, roundEnds: 'everyone', hints: true });
    expect('evil' in r).toBe(false);
    expect(sanitizeRules(null)).toEqual(DEFAULT_RULES);
  });
  it('describes only what changed', () => {
    expect(describeRules(DEFAULT_RULES)).toEqual([]);
    expect(describeRules({ ...DEFAULT_RULES, roundSeconds: 300, pointsCorrect: 20 })).toEqual(['Round timer: 5 min']);
  });
});

describe('scoring', () => {
  const on = { ...DEFAULT_RULES, scoring: true, penaltyWrong: 2, penaltySkip: 1 };
  it('adds the bonus for the first correct guess and subtracts penalties', () => {
    expect(turnPoints(on, { correct: true, rank: 1, wrongGuesses: 1, skips: 2 })).toBe(11);
    expect(turnPoints(on, { correct: true, rank: 2, wrongGuesses: 0, skips: 0 })).toBe(10);
    expect(turnPoints(on, { correct: false, rank: null, wrongGuesses: 3, skips: 0 })).toBe(-6);
  });
  it('is zero when scoring is off', () => expect(turnPoints(DEFAULT_RULES, { correct: true, rank: 1, wrongGuesses: 5, skips: 0 })).toBe(0));
  it('tracks local statistics', () => {
    let s = applyStat(EMPTY_STATS, { type: 'guessed', difficulty: 'hard', first: true });
    s = applyStat(applyStat(s, { type: 'guessed', difficulty: 'easy' }), { type: 'missed' });
    expect(s).toMatchObject({ guessed: 2, roundsPlayed: 3, bestStreak: 2, currentStreak: 0, firstGuesses: 1, byDifficulty: { easy: 1, medium: 0, hard: 1 } });
  });
});

describe('invitations', () => {
  it('reads codes and links', () => {
    expect(parseInvite(' abc-234 ')).toEqual({ type: 'room', code: 'ABC234' });
    for (const l of ['podcastgame://r/ABC234', 'https://play.example.com/r/ABC234?x=1', 'Join me! https://play.example.com/r/abc234 now']) expect(parseInvite(l)).toEqual({ type: 'room', code: 'ABC234' });
    expect(parseInvite('podcastgame://d/ABCDE23456')).toEqual({ type: 'deck', code: 'ABCDE23456' });
    expect(parseInvite('hello')).toBeNull();
    expect(parseInvite('ABC10O')).toBeNull();
  });
  it('round-trips', () => {
    for (const base of ['', 'https://play.example.com/']) expect(parseInvite(buildLink({ type: 'room', code: 'QRS789' }, base))).toEqual({ type: 'room', code: 'QRS789' });
  });
});

describe('identity display', () => {
  it('fits every name on phone screens without breaking a word', () => {
    for (const [width, height] of [[320, 420], [390, 640], [780, 300]] as const) {
      for (const widths of Object.values(metrics)) for (const i of ids) {
        expect([...i.name].every((c) => c in widths), i.name).toBe(true);
        const f = fitText(i.name, { width, height, widths });
        expect(f.lines.join(' ')).toBe(i.name.trim().split(/\s+/).join(' '));
        for (const l of f.lines) expect(textWidth(l, widths) * f.fontSize, i.name).toBeLessThanOrEqual(width + 1);
        expect(f.lines.length * 1.02 * f.fontSize).toBeLessThanOrEqual(height + 1);
        expect(f.fontSize, i.name).toBeGreaterThan(24);
      }
    }
  });
});

describe('remote settings', () => {
  it('falls back safely on anything malformed', () => {
    expect(sanitizeConfig(undefined)).toEqual(DEFAULT_CONFIG);
    const c = sanitizeConfig({ maxPlayers: 5000, theme: { gold: 'red', surface: '#101010' }, ads: { skipAfterSeconds: 30, placements: { lobby_break: { maxSeconds: 90 } } }, announcement: { title: '' } });
    expect(c.maxPlayers).toBe(100);
    expect(c.theme).toEqual({ surface: '#101010' });
    expect(c.ads.skipAfterSeconds).toBe(5);
    expect(c.ads.placements.lobby_break.maxSeconds).toBe(30);
    expect(c.announcement).toBeNull();
  });
  it('compares versions', () => { expect(versionLess('1.2.9', '1.10.0')).toBe(true); expect(versionLess('1.0.0', '1.0.0')).toBe(false); });
});
