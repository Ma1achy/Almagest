import { BoundedMap } from '../../../core/memory/cache';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import { madeRecord } from '../../../core/loading/maker-request';
import { answer, planOf, seaCore } from './core';

export interface RippleBand {
  readonly firstPerM: number;
  readonly lastPerM: number;
  readonly slopeVariance: number;
}
export interface RippleTiles {
  readonly rows: Float32Array<ArrayBuffer>;
  readonly bands: readonly RippleBand[];
  readonly longestM: number;
}

export const RIPPLE_BANDS = 3;
const SEA_BANDS = 5, CELLS = 128, FINEST_M = 0.012;
// source: cloud/ocean-2, a fresh breeze over open sea; what a place's own wind makes of each band is its strength there
const WIND_MS = 7, FETCH_M = 3e5, HOURS = 24, DEEP_M = 1e9, SEED = 5;
// source: OURS, twelve days, after which the short waves begin anew
const TURN_S = 2 ** 20;

const held = new BoundedMap<string, RippleTiles>(4);

// source: sea/rust tiles.rs, its finest bands; two rows a band (side, patch, first row, quickness; mean square slope, longest wave, seed), then a row a texel (slope along, slope across, its square, fold) of every level
export function rippleTiles(gravityMS2: number, at: Moment): RippleTiles {
  return held.getOrMake(gravityMS2 + '/' + at, () => seaCore.ask(c => {
    madeRecord(c.sea(gravityMS2, WIND_MS, 0, FETCH_M, HOURS, DEEP_M, SEED, CELLS, SEA_BANDS, FINEST_M), 'short waves');
    madeRecord(c.fill(TURN_S * phase(at, rate(TURN_S))), 'short waves');
    const all = planOf(c).bands, first = all.length - RIPPLE_BANDS, bands = all.slice(first);
    const tiles = bands.map((_, i) => { madeRecord(c.tiles(first + i), 'short wave tiles'); return answer(c); });
    const rows = new Float32Array(8 * RIPPLE_BANDS + tiles.reduce((sum, tile) => sum + tile.length, 0));
    let from = 8 * RIPPLE_BANDS;
    bands.forEach((band, i) => {
      const slopeVariance = band.along + band.across;
      rows.set([band.side, band.patch, from / 4, band.quick, slopeVariance, 2 * Math.PI / band.first, i + 1, CELLS], 8 * i);
      rows.set(tiles[i]!, from);
      from += tiles[i]!.length;
    });
    return { rows, longestM: 2 * Math.PI / bands[0]!.first,
      bands: bands.map(band => ({ firstPerM: band.first, lastPerM: band.last, slopeVariance: band.along + band.across })) };
  }));
}
