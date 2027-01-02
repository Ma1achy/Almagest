import { SHORE_HALF_M, SHORE_NODES, type ShoreFrame } from './frame';
import { shoreLate, shoreSize } from './noise.twin';
import { SHORE_ROWS, type ShoreMap } from './solve';

// source: OURS, how high each wave of a shore is and how late it comes change over sixty metres of its crest and more, so they are told at knots eight metres apart, for all the waves that stand over the square at one moment
export const KNOT_M = 8;
export const KNOTS = Math.ceil(2 * Math.SQRT2 * SHORE_HALF_M / KNOT_M) + 2;
// source: surf.wgsl, the last five waves before a place and the next two; the foam that a wall sends back lags by up to twice the time of its row and a second
const BEFORE = 6, AFTER = 3, LAGS = 2.2, LONGEST_LAG_S = 40;
const TIME = 0, LAG = 21, TOUCHED = 22, BURST = 23;

type Solved = Pick<ShoreMap, 'rows' | 'periodS' | 'way'> & { readonly frame: Pick<ShoreFrame, 'atM'> };
export interface KnownWaves { readonly data: Float32Array<ArrayBuffer>; readonly waves: number; readonly firstKnot: number; readonly wave: number; readonly ahead: number }

function span({ rows, periodS }: Solved) {
  let first = Infinity, last = -Infinity;
  for (let i = 0; i < SHORE_NODES * SHORE_NODES; i++) {
    const at = 4 * SHORE_ROWS * i, lagS = rows[at + LAG]!;
    first = Math.min(first, rows[at + TIME]!);
    last = Math.max(last, rows[at + TIME]!, rows[at + BURST]! > 0.02 && lagS < LONGEST_LAG_S ? rows[at + TOUCHED]! + LAGS * lagS + 1 : -Infinity);
  }
  return { before: Math.ceil(last / periodS) + BEFORE, ahead: Math.ceil(-first / periodS) + AFTER };
}

// source: OURS, a row for each wave in turn, so that a wave that comes takes the row of the one that is gone
export const waveRow = (wave: number, waves: number) => ((wave % waves) + waves) % waves;

export function knownWaves(map: Solved, seed: number, wave: number, was?: KnownWaves): KnownWaves {
  const { before, ahead } = was ? { before: was.waves - 1 - was.ahead, ahead: was.ahead } : span(map), waves = before + ahead + 1;
  const middleM = map.way[0] * map.frame.atM[1] - map.way[1] * map.frame.atM[0], firstKnot = was?.firstKnot ?? Math.floor((middleM - Math.SQRT2 * SHORE_HALF_M) / KNOT_M);
  const data = was ? was.data.slice() : new Float32Array(4 * KNOTS * waves), newest = wave + ahead, oldest = newest - waves + 1;
  for (let n = oldest; n <= newest; n++) {
    if (was && n <= was.wave + ahead && n > was.wave + ahead - waves) continue;
    const told = Array.from({ length: KNOTS + 1 }, (_, k) => [shoreSize(seed, n, (firstKnot + k) * KNOT_M), shoreLate(seed, n, (firstKnot + k) * KNOT_M)] as const);
    for (let k = 0; k < KNOTS; k++) data.set([...told[k]!, ...told[k + 1]!], 4 * (waveRow(n, waves) * KNOTS + k));
  }
  return { data, waves, firstKnot, wave, ahead };
}
