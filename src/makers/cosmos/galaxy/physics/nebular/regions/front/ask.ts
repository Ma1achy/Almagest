import * as det from '../../../../../../../core/math/det';
import { octDecode, octEncode, octWrap } from '../octa';
import { buildFrontMap, MSUN_PC3_PER_H, type FrontMap, type GasDensity } from './index';
export { MSUN_PC3_PER_H };

export interface FrontAsk {
  readonly photonsPerS: number;
  readonly ageMyr: number;
  readonly farPc: number;
  readonly leastPc: number;
  readonly dustToGas: number;
  readonly directions: number;
  readonly radii: number;
  readonly edge: number;
  readonly mean: number;
  readonly meanLow: number;
  readonly ln: Float32Array;
  // source: scene/regions/hii-clusters.ts birthCloud, the clump and the giant cloud round the young stars, before the field's own detail
  readonly clouds?: BirthClouds;
  readonly seed?: number;
  readonly massMsun?: number;
  // source: ../stir.ts boundEddy, km/s at one parsec
  readonly eddyKmS?: number;
}
export interface BirthClouds {
  readonly atPc: readonly number[]; readonly sigmaPc: number; readonly peakCm3: number;
  readonly giantAtPc: readonly number[]; readonly widePc: number; readonly giantCm3: number;
}

export const octDirection = (i: number, j: number, n: number) => octDecode((i + .5) / n, (j + .5) / n);

// source: OURS, a sample holds for the directions within about half the room between two of them, by the angle on the sphere, so that no fold of the map shows
const HOLDS = .6, AROUND = 2;
function densityOf({ directions: n, radii, leastPc, farPc, ln }: FrontAsk): GasDensity {
  const ways = Array.from({ length: n * n }, (_, k) => octDirection(k % n, Math.floor(k / n), n)), narrow = n * n / (8 * Math.PI * (HOLDS * HOLDS)), span = det.log(farPc / leastPc);
  const cells = new Int32Array(det.whole((2 * AROUND), 2)), weights = new Float64Array(cells.length);
  let held: readonly number[] | undefined;
  const hold = (d: readonly [number, number, number]) => {
    if (held === d) return;
    held = d;
    const [u, v] = octEncode(d), i = Math.floor(u * n - .5) + 1 - AROUND, j = Math.floor(v * n - .5) + 1 - AROUND;
    let all = 0;
    for (let q = 0; q < cells.length; q++) {
      const [a, b] = octWrap(i + q % (2 * AROUND), j + Math.floor(q / (2 * AROUND)), n), way = ways[a + n * b]!;
      cells[q] = a + n * b;
      all += weights[q] = det.exp(-narrow * (det.whole((way[0] - d[0]), 2) + det.whole((way[1] - d[1]), 2) + det.whole((way[2] - d[2]), 2)));
    }
    for (let q = 0; q < cells.length; q++) weights[q]! /= all;
  };
  return (d, r) => {
    hold(d);
    const z = Math.min(radii - 1, Math.max(0, det.log(r / leastPc) / span * radii - .5)), k = Math.min(radii - 2, Math.floor(z));
    let near = 0, far = 0;
    for (let q = 0; q < cells.length; q++) { near += weights[q]! * ln[cells[q]! + n * n * k]!; far += weights[q]! * ln[cells[q]! + n * n * (k + 1)]!; }
    return det.exp(near + (far - near) * (z - k));
  };
}

export function frontOf(ask: FrontAsk, n: number): FrontMap {
  return buildFrontMap({ q: ask.photonsPerS, ageMyr: ask.ageMyr, rMax: ask.farPc, dustToGas: ask.dustToGas, spread: 1 }, densityOf(ask), n);
}
