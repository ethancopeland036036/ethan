/**
 * The rules engine. Each rule is one entry in RULE_DEFS: the settings screen, validation, the
 * summary line and the server-side copy (supabase/migrations: `rule_defs`) are all driven by it.
 * To add a rule: add it here, add the row to `rule_defs`, then act on it where it applies.
 */
interface BaseDef {
  label: string;
  help?: string;
  group: 'Time' | 'Questions and guesses' | 'Rounds' | 'Scoring' | 'Players';
  /** Only shown when this returns true. */
  when?: (r: Rules) => boolean;
}
export interface NumberDef extends BaseDef {
  type: 'number';
  default: number;
  min: number;
  max: number;
  /** Offered as chips. Any value in range is still valid. */
  choices: number[];
  unit?: 'seconds' | 'points';
  /** Wording for 0, e.g. "Unlimited". */
  zero?: string;
}
export interface BoolDef extends BaseDef {
  type: 'bool';
  default: boolean;
}
export interface EnumDef<T extends string = string> extends BaseDef {
  type: 'enum';
  default: T;
  options: { value: T; label: string }[];
}
export type RuleDef = NumberDef | BoolDef | EnumDef;

export interface Rules {
  roundSeconds: number;
  playerSeconds: number;
  questionStyle: 'yesno' | 'open';
  questionLimit: number;
  guessLimit: number;
  hints: boolean;
  turnRotation: boolean;
  rounds: number;
  roundEnds: 'everyone' | 'first';
  autoAdvance: boolean;
  scoring: boolean;
  confirmGuesses: 'self' | 'host';
  pointsCorrect: number;
  bonusFirst: number;
  penaltyWrong: number;
  penaltySkip: number;
  targetScore: number;
  allowSkip: boolean;
  allowRepeats: boolean;
  allowLateJoin: boolean;
}
export type RuleKey = keyof Rules;

const scoringOn = (r: Rules) => r.scoring;

export const RULE_DEFS: { [K in RuleKey]: RuleDef } = {
  roundSeconds: { type: 'number', group: 'Time', label: 'Round timer', default: 0, min: 0, max: 3600, choices: [0, 120, 300, 600, 900], unit: 'seconds', zero: 'Off' },
  playerSeconds: { type: 'number', group: 'Time', label: 'Timer per player', help: 'Starts when each player reveals their person.', default: 0, min: 0, max: 1800, choices: [0, 60, 120, 180, 300], unit: 'seconds', zero: 'Off' },

  questionStyle: { type: 'enum', group: 'Questions and guesses', label: 'Questions', default: 'open', options: [{ value: 'open', label: 'Anything goes' }, { value: 'yesno', label: 'Yes or no only' }] },
  questionLimit: { type: 'number', group: 'Questions and guesses', label: 'Questions each', default: 0, min: 0, max: 100, choices: [0, 5, 10, 20], zero: 'Unlimited' },
  guessLimit: { type: 'number', group: 'Questions and guesses', label: 'Guesses each', default: 0, min: 0, max: 20, choices: [0, 1, 3, 5], zero: 'Unlimited' },
  hints: { type: 'bool', group: 'Questions and guesses', label: 'Hints', default: true },
  turnRotation: { type: 'bool', group: 'Questions and guesses', label: 'Take turns asking', help: 'Shows whose turn it is. Everyone keeps their person the whole time.', default: false },

  rounds: { type: 'number', group: 'Rounds', label: 'Rounds', default: 0, min: 0, max: 50, choices: [0, 1, 3, 5, 10], zero: 'Unlimited' },
  roundEnds: { type: 'enum', group: 'Rounds', label: 'Round ends when', default: 'everyone', options: [{ value: 'everyone', label: 'Everyone guesses' }, { value: 'first', label: 'Someone guesses' }] },
  autoAdvance: { type: 'bool', group: 'Rounds', label: 'Start next round automatically', default: false },

  scoring: { type: 'bool', group: 'Scoring', label: 'Keep score', default: false },
  confirmGuesses: { type: 'enum', group: 'Scoring', label: 'Correct guesses', default: 'self', options: [{ value: 'self', label: 'Honor system' }, { value: 'host', label: 'Host confirms' }] },
  pointsCorrect: { type: 'number', group: 'Scoring', label: 'Correct guess', default: 10, min: 0, max: 100, choices: [1, 5, 10, 20], unit: 'points', when: scoringOn },
  bonusFirst: { type: 'number', group: 'Scoring', label: 'First to guess bonus', default: 5, min: 0, max: 100, choices: [0, 1, 5, 10], unit: 'points', when: scoringOn },
  penaltyWrong: { type: 'number', group: 'Scoring', label: 'Wrong guess penalty', default: 0, min: 0, max: 100, choices: [0, 1, 2, 5], unit: 'points', when: scoringOn },
  penaltySkip: { type: 'number', group: 'Scoring', label: 'Skip penalty', default: 0, min: 0, max: 100, choices: [0, 1, 2, 5], unit: 'points', when: scoringOn },
  targetScore: { type: 'number', group: 'Scoring', label: 'Play to', default: 0, min: 0, max: 1000, choices: [0, 25, 50, 100], unit: 'points', zero: 'No target', when: scoringOn },

  allowSkip: { type: 'bool', group: 'Players', label: 'Allow skipping', default: true },
  allowRepeats: { type: 'bool', group: 'Players', label: 'Allow repeats between rounds', help: 'Two players never share a person in the same round.', default: false },
  allowLateJoin: { type: 'bool', group: 'Players', label: 'Allow joining mid-round', default: true },
};

export const RULE_KEYS = Object.keys(RULE_DEFS) as RuleKey[];
export const RULE_GROUPS = ['Questions and guesses', 'Rounds', 'Time', 'Scoring', 'Players'] as const;

export const DEFAULT_RULES: Rules = Object.fromEntries(RULE_KEYS.map((k) => [k, RULE_DEFS[k].default])) as unknown as Rules;

function valid(def: RuleDef, v: unknown): boolean {
  if (def.type === 'bool') return typeof v === 'boolean';
  if (def.type === 'enum') return def.options.some((o) => o.value === v);
  return typeof v === 'number' && Number.isInteger(v) && v >= def.min && v <= def.max;
}

/** Keeps every valid value and replaces the rest from `base`. Never throws on untrusted input. */
export function sanitizeRules(input: unknown, base: Rules = DEFAULT_RULES): Rules {
  const src = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  return Object.fromEntries(RULE_KEYS.map((k) => [k, valid(RULE_DEFS[k], src[k]) ? src[k] : base[k]])) as unknown as Rules;
}

export function rulesEqual(a: Rules, b: Rules): boolean {
  return RULE_KEYS.every((k) => a[k] === b[k]);
}

export function formatRuleValue(def: RuleDef, v: unknown): string {
  if (def.type === 'bool') return v ? 'On' : 'Off';
  if (def.type === 'enum') return def.options.find((o) => o.value === v)?.label ?? String(v);
  const n = v as number;
  if (n === 0 && def.zero) return def.zero;
  if (def.unit === 'seconds') return n % 60 === 0 ? `${n / 60} min` : n < 60 ? `${n} sec` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  return String(n);
}

/** Short list of what differs from the simple default game. */
export function describeRules(r: Rules): string[] {
  return RULE_KEYS.filter((k) => r[k] !== DEFAULT_RULES[k] && (RULE_DEFS[k].when?.(r) ?? true)).map((k) => {
    const d = RULE_DEFS[k];
    if (d.type === 'bool') return r[k] ? d.label : `${d.label}: off`;
    return `${d.label}: ${formatRuleValue(d, r[k])}`;
  });
}

export interface RulePreset {
  id: string;
  name: string;
  rules: Rules;
}
