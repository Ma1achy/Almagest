/** What a page of ground is (page.ts says what its bytes mean), and what every maker of pages does with its heights and shares. */
import { CELLS, STORE, direction, nodeAt } from '../../../../core/math/cube';
import { add, len, scale } from '../../../../makers/land/noise';

export const HALF = CELLS / 2 + 2, DIRECTIONS = 8;
export interface Page {
  height: Float32Array; share: Uint8Array; state: Uint8Array; cover: Uint8Array; horizon: Int8Array;
  midM: number; lowM: number; highM: number;
  /** Tangent of the steepest way between neighbouring nodes: with `highM` it says how far a ray may go. */
  steepest: number;
  /** Rows of the planet's list; `rest` is the mean of the others, one weight for each of the list. */
  names: [number, number, number, number, number]; rest: Float32Array;
}
/** Names the page's five widest substances and writes the shares, `sum.length` for each texel, into its bytes. */
export function packShares(page: Page, shares: Float64Array, sum: Float64Array): void {
  const K = sum.length;
  // The five that cover most, by their place in the list; equal amounts in the list's order.
  const top = [...sum.keys()].sort((a, b) => sum[b]! - sum[a]! || a - b), left = top.slice(5), other = left.reduce((a, q) => a + sum[q]!, 0);
  page.names = top.slice(0, 5).sort((a, b) => a - b) as Page['names'];
  for (const q of left) page.rest[q] = other > 0 ? sum[q]! / other : 1 / left.length;
  // The running sum of the whole list is rounded, not each share: pages that name different ones then store the same numbers, and the rest is right too.
  const whole = new Uint8Array(K);
  for (let k = 0; k < STORE * STORE; k++) {
    for (let q = 0, run = 0, last = 0; q < K; q++) { run += shares[k * K + q]!; const now = Math.round(255 * Math.min(run, 1)); whole[q] = now - last; last = now; }
    page.names.forEach((q, c) => { if (c < 4) page.share[4 * k + c] = whole[q]!; else page.state[4 * k + 3] = whole[q]!; });
  }
}

/** What holds for a whole page of these heights (m, by the page's own nodes 0 to 64). */
export function bounds(radiusM: number, face: number, level: number, i: number, j: number, h: (x: number, y: number) => number): Pick<Page, 'midM' | 'lowM' | 'highM' | 'steepest'> {
  let lowM = Infinity, highM = -Infinity, steepest = 0;
  const at = (x: number, y: number) => direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
  for (let y = 0; y <= CELLS; y++) for (let x = 0; x <= CELLS; x++) {
    const z = h(x, y), p = at(x, y);
    lowM = Math.min(lowM, z); highM = Math.max(highM, z);
    // A cell's plane can be steeper than either of its sides, by their two slopes together.
    let sum = 0;
    for (const [a, b] of [[x + 1, y], [x, y + 1]] as const) if (a <= CELLS && b <= CELLS) sum += (Math.abs(h(a, b) - z) / (len(add(at(a, b), scale(p, -1))) * radiusM)) ** 2;
    steepest = Math.max(steepest, Math.sqrt(2 * sum));
  }
  return { midM: Math.fround((lowM + highM) / 2), lowM, highM, steepest };
}

