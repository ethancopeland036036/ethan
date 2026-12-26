/** Returns a float in [0, 1). The app injects a crypto-backed source; tests inject a seeded one. */
export type Rng = () => number;

export function randomInt(rng: Rng, maxExclusive: number): number {
  if (maxExclusive <= 0) throw new RangeError('maxExclusive must be positive');
  return Math.min(Math.floor(rng() * maxExclusive), maxExclusive - 1);
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Deterministic generator for tests and previews (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cryptoRng(getRandomValues: (a: Uint32Array) => unknown): Rng {
  return () => {
    const buf = new Uint32Array(1);
    getRandomValues(buf);
    return buf[0]! / 4294967296;
  };
}
