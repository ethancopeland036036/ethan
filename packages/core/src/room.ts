import type { Rules } from './rules';
import type { Difficulty } from './types';

/** Shape of `get_room_state`. It never contains an identity that is still secret. */
export type RoomStatus = 'lobby' | 'playing' | 'paused' | 'results' | 'ended';
export type PlayerRoundStatus = 'hidden' | 'revealed' | 'pending' | 'guessed' | 'out' | 'waiting';

export interface RoomPlayer {
  id: string;
  nickname: string;
  isHost: boolean;
  isMe: boolean;
  online: boolean;
  ready: boolean;
  score: number;
  /** null outside a round. */
  round: {
    status: PlayerRoundStatus;
    rank: number | null;
    questions: number;
    wrongGuesses: number;
    skips: number;
    hintsUsed: number;
    points: number;
    /** Only after this player has guessed, or once the round is over. */
    identity: string | null;
    deadline: string | null;
  } | null;
}

export interface RoomState {
  id: string;
  code: string;
  status: RoomStatus;
  version: number;
  serverNow: string;
  maxPlayers: number;
  rules: Rules;
  categoryIds: string[];
  difficulties: Difficulty[];
  customCards: number;
  poolSize: number;
  roundNumber: number;
  roundId: string | null;
  roundEndsAt: string | null;
  nextRoundAt: string | null;
  turnPlayerId: string | null;
  gameOver: boolean;
  me: string;
  players: RoomPlayer[];
}

export const ROOM_ERRORS: Record<string, string> = {
  ROOM_NOT_FOUND: 'No room with that code. Check it and try again.',
  ROOM_FULL: 'This room is full.',
  ROOM_ENDED: 'This room has ended.',
  REMOVED: 'The host removed you from this room.',
  LATE_JOIN_OFF: 'A round is in progress. Try again when it ends.',
  NICKNAME_TAKEN: 'Someone in this room already has that nickname.',
  NICKNAME_INVALID: 'Enter a nickname of 1 to 20 characters.',
  TEXT_NOT_ALLOWED: 'Please choose different wording.',
  NOT_HOST: 'Only the host can do that.',
  NOT_IN_ROOM: 'You are no longer in this room.',
  NEED_PLAYERS: 'You need at least 2 players to start.',
  POOL_TOO_SMALL: 'Not enough people for everyone. Add categories, difficulties or a deck.',
  NO_CONTENT: 'Choose at least one category or deck.',
  RATE_LIMITED: 'Too many tries. Wait a minute and try again.',
  SKIP_OFF: 'Skipping is off in this game.',
  HINTS_OFF: 'Hints are off in this game.',
  NO_MORE_HINTS: 'No more hints for this person.',
  NO_QUESTIONS_LEFT: 'You have used all your questions.',
  TIME_UP: 'Time is up.',
  ROUND_OVER: 'This round is over.',
  STALE: 'The game has moved on.',
  DECK_NOT_FOUND: 'No deck with that code, or it has expired.',
  DECK_INVALID: 'This deck cannot be shared. It needs a name and at least one person.',
  ROUND_ACTIVE: 'Finish this round first.',
  MULTIPLAYER_OFF: 'Rooms are unavailable right now. Quick Play still works.',
  SHARING_OFF: 'Deck sharing is unavailable right now.',
  NOT_CONFIGURED: 'Rooms are not set up in this build. Quick Play still works.',
  TARGET_NOT_IN_ROOM: 'That player has left.',
};

export function roomErrorText(code: string | undefined): string {
  return (code && ROOM_ERRORS[code]) || 'Could not reach the game. Check your connection and try again.';
}
