export type Difficulty = 'easy' | 'medium' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];

export interface Category {
  id: string;
  label: string;
  group: string;
  /** Aggregates ("All athletes") resolve to every identity in the listed categories. */
  includes?: string[];
}

/** One guessable person or character. `cats` holds direct category ids only. */
export interface Identity {
  id: string;
  name: string;
  difficulty: Difficulty;
  cats: string[];
  decades: number[];
  hint: string;
  /** Licensed pictures only, added in the dashboard. The credit is always shown with it. */
  image?: { url: string; credit: string } | null;
}

export interface DeckCard {
  id: string;
  name: string;
  difficulty: Difficulty;
  hint?: string;
}

export interface Deck {
  id: string;
  name: string;
  cards: DeckCard[];
  createdAt: number;
  updatedAt: number;
  /** Code of the private share, when the owner has shared this deck. */
  shareCode?: string;
}

/** What a game draws from. Shared by Quick Play and rooms. */
export interface ContentSelection {
  categoryIds: string[];
  difficulties: Difficulty[];
  deckIds: string[];
}

/** A playable card, whichever source it came from. */
export interface Card {
  key: string;
  name: string;
  difficulty: Difficulty;
  hint: string;
  image?: { url: string; credit: string } | null;
  source: 'identity' | 'deck';
  cats: string[];
}
