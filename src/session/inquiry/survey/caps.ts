// source: OURS, the rounding of a number of 32 bits through a length of two parts
const SAME = 1e-5;
// source: OURS, one node in a hundred; a true extreme is reached at one place
const LEAST_SHARE = 0.01;
const LEAST_COUNT = 8;

export interface Standing { readonly limit: number; readonly side: 'most' | 'least'; readonly share: number; readonly count: number }

export function standingAt(values: ArrayLike<number>): Standing | undefined {
  let least = Infinity, most = -Infinity;
  for (let i = 0; i < values.length; i++) { const value = values[i]!; if (Number.isFinite(value)) { least = Math.min(least, value); most = Math.max(most, value); } }
  if (!(most - least > SAME * Math.max(Math.abs(most), Math.abs(least)))) return;
  let found: Standing | undefined;
  for (const [side, limit] of [['most', most], ['least', least]] as const) {
    // source: a share ends at nought and at one by its nature, and so does what is not there
    if (limit === 0 || limit === 1) continue;
    let count = 0;
    for (let i = 0; i < values.length; i++) if (Math.abs(values[i]! - limit) <= SAME * Math.abs(limit)) count++;
    const share = count / values.length;
    if (count >= LEAST_COUNT && share >= LEAST_SHARE && share > (found?.share ?? 0)) found = { limit, side, share, count };
  }
  return found;
}
