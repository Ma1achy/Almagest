/** The coat of an animal as shares of the three hairs that it is mixed from (engine/matter/hair.ts). */
import { HAIRS, HAIR_AT, sentByHair } from '../../engine/matter/hair';

const STEPS = 32, SPLIT = 24;
let table: Uint32Array | undefined;
/** Shares of pale, red and dark hair, 8 bits each, that come nearest to a hair with these doses, over their roots from 0 to 8. */
function shares(): Uint32Array {
  if (table) return table;
  const own = (['pale', 'red', 'dark'] as const).map(h => HAIR_AT.map(um => sentByHair(HAIRS[h][0], HAIRS[h][1], um))) as [number[], number[], number[]];
  return table = Uint32Array.from({ length: STEPS * STEPS }, (_, k) => {
    const dose = (i: number) => 8 * (i / (STEPS - 1)) ** 2, want = HAIR_AT.map(um => Math.sqrt(sentByHair(dose(k % STEPS), dose(Math.floor(k / STEPS)), um)));
    let best = Infinity, at = 0;
    for (let i = 0; i <= SPLIT; i++) for (let j = 0; j <= SPLIT - i; j++) {
      const p = i / SPLIT, r = j / SPLIT, d = 1 - p - r, off = want.reduce((a, w, c) => a + (Math.sqrt(p * own[0][c]! + r * own[1][c]! + d * own[2][c]!) - w) ** 2, 0);
      if (off < best) { best = off; at = Math.round(255 * p) | Math.round(255 * r) << 8 | Math.round(255 * d) << 16; }
    }
    return at;
  });
}
/** A coat word of the builder (dark, red, bareness, length) as the shader wants it: shares of the three hairs, and bareness in the last byte. */
export function coatWord(w: number): number {
  const t = shares(), i = (b: number) => Math.round(b / 255 * (STEPS - 1));
  return (t[i(w >>> 8 & 255) * STEPS + i(w & 255)]! | (w >>> 16 & 255) << 24) >>> 0;
}
