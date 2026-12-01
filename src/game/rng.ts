// Mulberry32 seeded PRNG — pure, deterministic, state threaded through GameState.rngState.

export function nextRng(state: number): { value: number; nextState: number } {
  let t = (state + 0x6d2b79f5) | 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function randInt(state: number, maxExclusive: number): { value: number; nextState: number } {
  const { value, nextState } = nextRng(state);
  return { value: Math.floor(value * maxExclusive), nextState };
}

export function shuffleWithRng<T>(items: readonly T[], rngState: number): { items: T[]; rngState: number } {
  const arr = items.slice();
  let s = rngState;
  for (let i = arr.length - 1; i > 0; i--) {
    const r = randInt(s, i + 1);
    s = r.nextState;
    const tmp = arr[i]!;
    arr[i] = arr[r.value]!;
    arr[r.value] = tmp;
  }
  return { items: arr, rngState: s };
}
