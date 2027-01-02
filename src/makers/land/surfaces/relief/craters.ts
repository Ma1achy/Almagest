import { atOnce } from '../../../../core/workers/steps';
import { len, sub, type Vector3 } from '../core.ts';
import {
  REACH,
  ageOf,
  basins as sharedBasins,
  exposure,
  gatherSteps as sharedGather,
  secondaries,
  strewnCraters,
  type Crater,
  type CraterLaw,
  type ImpactSurvey,
} from '../../terrain/craters-law.ts';
import type { World } from '../worlds.ts';
import { type CraterGround, lostCraterSlope, stampDetailed } from '../../terrain/craters-stamp.ts';

export {
  REACH,
  ageOf,
  exposure,
  lostCraterSlope,
  secondaries,
  strewnCraters,
  type Crater,
  type CraterLaw,
};

export function basins(R: number, n1: number, l: CraterLaw, seed: number, dmax = 0.8 * R): Crater[] {
  return sharedBasins(R, n1, l, seed, dmax, true);
}

export function gather(...args: Parameters<typeof gatherSteps>): void {
  atOnce(gatherSteps(...args));
}

export function gatherSteps(
  c: Vector3,
  rad: number,
  R: number,
  n1: number,
  l: CraterLaw,
  seed: number,
  dmin: number,
  out: Crater[],
  survey?: ImpactSurvey,
): Generator<void, void> {
  return sharedGather(c, rad, R, n1, l, seed, dmin, out, survey, undefined, true, len);
}

export type Ground = CraterGround;

export function stamp(k: Crater, d: number, along: Vector3, texel: number, g: Ground, base: number): void {
  stampDetailed(k, d, along, texel, g, base, len);
}

const wide = new WeakMap<World, readonly Crater[]>();
export function wideCraters(w: World): readonly Crater[] {
  return atOnce(wideCraterSteps(w));
}

export function* wideCraterSteps(w: World, visible?: (ageExposure: number) => boolean): Generator<void, readonly Crater[]> {
  const held = wide.get(w);
  if (held) return visible ? held.filter(k => visible(k.n1)) : held;
  if (!w.craters) return [];
  const out: Crater[] = [], diameterM = 2e4;
  yield* sharedGather([0, 0, 0], w.R, w.R, exposure(w.age), w.craters, w.seed + 901, diameterM, out, { visible }, undefined, true, len);
  const faces: Vector3[] = [];
  for (const side of [-1, 1]) for (let axis = 0; axis < 3; axis++) {
    const c: Vector3 = [0, 0, 0];
    c[axis] = side * w.R;
    faces.push(c);
  }
  const groups = faces.map((): Crater[] => []);
  for (let i = 0; i < out.length; i++) {
    if (i % 128 === 0) yield;
    const k = out[i]!;
    const first = faces.findIndex(c => len(sub(c, k.c)) <= w.R + k.within!);
    groups[first]!.push(k);
  }
  const all = groups.flat();
  if (!visible) wide.set(w, all);
  return all;
}
