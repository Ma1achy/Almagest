// source: Tommy Ettinger, Mulberry32.
export const MULBERRY_STEP = 0x6d2b79f5;

export function mulberryWords(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + MULBERRY_STEP) >>> 0;
    let t = Math.imul(state ^ state >>> 15, state | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return (t ^ t >>> 14) >>> 0;
  };
}

export function mulberry32(seed: number) {
  const word = mulberryWords(seed);
  return () => word() / 4294967296;
}
