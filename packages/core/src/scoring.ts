import type { Rules } from './rules';

export interface TurnResult {
  correct: boolean;
  /** 1 = first in the round to guess correctly. */
  rank: number | null;
  wrongGuesses: number;
  skips: number;
}

/** Mirrors `private.turn_points` in the database, which is authoritative for rooms. */
export function turnPoints(rules: Rules, t: TurnResult): number {
  if (!rules.scoring) return 0;
  let p = 0;
  if (t.correct) p += rules.pointsCorrect + (t.rank === 1 ? rules.bonusFirst : 0);
  return p - t.wrongGuesses * rules.penaltyWrong - t.skips * rules.penaltySkip;
}

export function leaders<T extends { score: number }>(players: readonly T[]): T[] {
  if (players.length === 0) return [];
  const top = Math.max(...players.map((p) => p.score));
  return players.filter((p) => p.score === top);
}

export interface LocalStats {
  gamesPlayed: number;
  roundsPlayed: number;
  guessed: number;
  skipped: number;
  firstGuesses: number;
  wins: number;
  currentStreak: number;
  bestStreak: number;
  byDifficulty: { easy: number; medium: number; hard: number };
}

export const EMPTY_STATS: LocalStats = {
  gamesPlayed: 0, roundsPlayed: 0, guessed: 0, skipped: 0, firstGuesses: 0, wins: 0, currentStreak: 0, bestStreak: 0,
  byDifficulty: { easy: 0, medium: 0, hard: 0 },
};

export type StatEvent =
  | { type: 'game' }
  | { type: 'guessed'; difficulty: 'easy' | 'medium' | 'hard'; first?: boolean }
  | { type: 'missed' }
  | { type: 'skipped' }
  | { type: 'won' };

export function applyStat(s: LocalStats, e: StatEvent): LocalStats {
  switch (e.type) {
    case 'game':
      return { ...s, gamesPlayed: s.gamesPlayed + 1 };
    case 'guessed': {
      const currentStreak = s.currentStreak + 1;
      return {
        ...s, roundsPlayed: s.roundsPlayed + 1, guessed: s.guessed + 1, firstGuesses: s.firstGuesses + (e.first ? 1 : 0),
        currentStreak, bestStreak: Math.max(s.bestStreak, currentStreak),
        byDifficulty: { ...s.byDifficulty, [e.difficulty]: s.byDifficulty[e.difficulty] + 1 },
      };
    }
    case 'missed':
      return { ...s, roundsPlayed: s.roundsPlayed + 1, currentStreak: 0 };
    case 'skipped':
      return { ...s, skipped: s.skipped + 1 };
    case 'won':
      return { ...s, wins: s.wins + 1 };
  }
}
