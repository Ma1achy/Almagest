import type { LatticeCell, Vec3 } from '../interface';
import { TILE } from '../interface';
import { whole } from '../../core/math/det';
import { COARSEST, spacing } from '../address/field';
import { DEEPEST } from '../catalogue/hosts';
import { hashCell } from '../noise';
import { coarseBandForLevel, coarseWebField } from './coarse-field';

export const STANDS_FROM = 3;
// source: catalogue of seed 1, tiles of each level at 60 places within 13 Gpc, errors 1 to 3 % from level 7 on; galaxies and r-band Suns after dust per comoving Mpc^3 of early matter, levels 6 to 12
const NUMBER = [2.633e-8, 4.134e-6, 6.217e-5, 5.397e-4, 6.834e-3, 5.077e-2, 3.547e-1];
const LIGHT_SUN = [7.567e3, 6.828e5, 5.59e6, 2.113e7, 5.654e7, 3.308e7, 2.963e6];
// source: the same tiles, shares of the light by kind (light.ts KINDS)
const FORMS = [
  [0, 0, 0, .901, 0, 0, 0, .099, 0], [.002, .002, 0, .871, 0, 0, 0, .124, 0], [.017, .007, .02, .856, 0, 0, 0, .101, 0],
  [.04, .034, .217, .631, 0, 0, 0, .077, .002], [.276, .235, .227, .131, .005, .003, 0, .033, .09],
  [.102, .035, .044, .003, .681, .056, 0, .011, .067], [0, 0, .026, .005, .782, .178, .001, .007, 0],
];

export interface Stood { number: number; lightSun: number; forms: readonly number[] }

export interface StoodSample extends Stood {
  readonly displacedMpc: Vec3;
  readonly delta: number;
  readonly densityWeight: number;
}

export function stoodFor(level: number): Stood {
  let number = 0, lightSun = 0;
  const forms = FORMS[0]!.map(() => 0);
  for (let i = Math.max(0, level + 1 - COARSEST); i < NUMBER.length; i++) {
    number += NUMBER[i]!;
    lightSun += LIGHT_SUN[i]!;
    FORMS[i]!.forEach((share, f) => { forms[f]! += share * LIGHT_SUN[i]!; });
  }
  return { number, lightSun, forms: forms.map(light => lightSun ? light / lightSun : 0) };
}

export function stoodAt(seed: number, level: number, qMpc: Vec3, growth = 1, base = stoodFor(level)): StoodSample {
  const sample = coarseWebField(seed).sampleAt(qMpc, coarseBandForLevel(level), growth);
  return {
    number: base.number * sample.densityWeight,
    lightSun: base.lightSun * sample.densityWeight,
    forms: base.forms,
    displacedMpc: sample.displacedMpc,
    delta: sample.delta,
    densityWeight: sample.densityWeight,
  };
}

export const standsSide = (level: number) => level >= DEEPEST ? 0 : level === DEEPEST - 1 ? 4 : 6;
// source: rms of an even draw from an interval over its width, 1 / sqrt(12)
const EVEN = Math.sqrt(1 / 12);
export const standsErrorMpc = (level: number) => EVEN * tileMpc(level) / 2 / Math.max(1, standsSide(level));
export const standsPerOctant = (level: number) => whole(standsSide(level), 3);

export function standNumber(level: number, at: readonly number[]) {
  const side = standsSide(level), [x, y, z] = at.map(v => Math.max(0, Math.min(2 * side - 1, Math.floor(v * 2 * side)))) as Vec3;
  const octant = (x >= side ? 4 : 0) + (y >= side ? 2 : 0) + (z >= side ? 1 : 0);
  return octant * whole(side, 3) + ((x % side) * side + y % side) * side + z % side;
}

const FAMILY = 300, SPLIT = 65536;

export function standShares(seed: number, { level, cell }: LatticeCell, octant: number, n: number): Vec3 {
  const side = standsSide(level), wide = 2 * side;
  const own = [Math.floor(n / (side * side)) + (octant >> 2) * side, Math.floor(n / side) % side + (octant >> 1 & 1) * side, n % side + (octant & 1) * side];
  const { hi, lo } = hashCell(seed, FAMILY + level, ...own.map((v, a) => v + cell[a]! * wide) as Vec3);
  return [(own[0]! + (hi >>> 16) / SPLIT) / wide, (own[1]! + (hi & 0xffff) / SPLIT) / wide, (own[2]! + (lo >>> 16) / SPLIT) / wide];
}

export const tileMpc = (level: number) => TILE * spacing(level);
export const parentOf = ({ level, cell }: LatticeCell): LatticeCell => ({ level: level - 1, cell: cell.map(c => Math.floor(c / 2)) as Vec3 });
export const octantOf = ({ cell }: LatticeCell) => (cell[0] & 1) * 4 + (cell[1] & 1) * 2 + (cell[2] & 1);
