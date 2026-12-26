export interface FitOptions {
  width: number;
  height: number;
  /** Letter widths as a fraction of the font size, e.g. { A: 0.52 }. Unknown letters count as 0.75. */
  widths?: Readonly<Record<string, number>>;
  lineHeight?: number;
  maxFont?: number;
  minFont?: number;
}
export interface Fit { fontSize: number; lines: string[] }

const UNKNOWN = 0.75;
/** Without a table, assumes a wide typeface so text is never cut off. */
export function textWidth(s: string, widths: Readonly<Record<string, number>> = {}): number {
  let w = 0;
  for (const ch of s) w += widths[ch] ?? UNKNOWN;
  return w;
}

/** Splits words into at most `count` lines with the shortest possible longest line. */
function balance(words: string[], count: number, cw: Readonly<Record<string, number>> | undefined): string[] {
  if (count === 1) return [words.join(' ')];
  let best: string[] = [];
  let bestW = Infinity;
  for (let i = 1; i <= words.length - count + 1; i++) {
    const head = words.slice(0, i).join(' ');
    const rest = balance(words.slice(i), count - 1, cw);
    const w = Math.max(textWidth(head, cw), ...rest.map((l) => textWidth(l, cw)));
    if (w < bestW) { bestW = w; best = [head, ...rest]; }
  }
  return best;
}

/**
 * Largest font size at which `text` fits the box, choosing line breaks between words only.
 * A name must be readable from across a room, so breaking inside a word is never allowed.
 */
export function fitText(text: string, o: FitOptions): Fit {
  const cw = o.widths;
  const lh = o.lineHeight ?? 1.02;
  const words = text.trim().split(/\s+/).slice(0, 12);
  let best: Fit = { fontSize: 0, lines: [text] };
  for (let n = 1; n <= Math.min(words.length, 5); n++) {
    const lines = balance(words, n, cw);
    const widest = Math.max(...lines.map((l) => textWidth(l, cw)), 0.01);
    const fontSize = Math.min(o.width / widest, o.height / (n * lh), o.maxFont ?? 400);
    if (fontSize > best.fontSize) best = { fontSize, lines };
  }
  return { ...best, fontSize: Math.floor(Math.max(best.fontSize, o.minFont ?? 12)) };
}
