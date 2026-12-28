import { len, type Vector3 } from '../core.ts';
import {
  REACH,
  ageOf,
  basins as sharedBasins,
  exposure,
  gather as sharedGather,
  secondaries as sharedSecondaries,
  type Crater,
  type CraterLaw,
} from '../../terrain/craters-law.ts';
import { lostCraterSlope, stampDetailed } from '../../terrain/craters-stamp.ts';

export {
  REACH,
  ageOf,
  exposure,
  lostCraterSlope,
  type Crater,
  type CraterLaw,
};

export function basins(R: number, n1: number, l: CraterLaw, seed: number, dmax = 0.8 * R): Crater[] {
  return sharedBasins(R, n1, l, seed, dmax, true);
}

export function gather(
  c: Vector3,
  rad: number,
  R: number,
  n1: number,
  l: CraterLaw,
  seed: number,
  dmin: number,
  out: Crater[],
): void {
  sharedGather(c, rad, R, n1, l, seed, dmin, out, REACH, undefined, true, len);
}

export function secondaries(
  k: Crater,
  l: CraterLaw,
  R: number,
  c: Vector3,
  rad: number,
  dmin: number,
  out: Crater[],
): void {
  sharedSecondaries(k, l, R, c, rad, dmin, out, true, len);
}

export interface Ground { h: number; n1: number; fresh: number; cover: number[] }

export function stamp(k: Crater, d: number, along: Vector3, texel: number, g: Ground, base: number): void {
  stampDetailed(k, d, along, texel, g, base, len);
}
