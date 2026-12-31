import { broken, failed, succeeded, type Result } from '../../../core/result';
import type { Vector3 } from '../surfaces/core.ts';
import { SPECTRA, sample, type Material } from '../surfaces/materials.ts';
import type { SpringWater } from '../waters/face';
import type { HangingRock } from './hanging.ts';
import { isLandform, landform } from './landforms/place.ts';
import { firePlace, isFire } from './landforms/fire/place.ts';
import { isLavaPlace, lavaPlace } from './lava-places/place.ts';
import type { Loading } from '../../../core/loading/held-file';
import { cragSoon } from './crags/index.ts';
import { cragPlace, isCrag } from './crags/place.ts';
import { faultSoon } from './faults/index.ts';
import { faultPlace, isFault } from './faults/place.ts';
import type { Lamp } from './lava-places/heat.ts';
import { isLandKind, landKind } from './patterns/place.ts';
import { isWater, waterPlace } from './landforms/water/place.ts';

export interface Painting { sent: Float64Array; rough: number; matte?: number; wet?: number; facing?: Vector3; soil: boolean; water?: number; closed?: number; warm?: number; open?: number; lamp?: Lamp; gloss?: number }
export interface StandingWater {
  levelM(x: number, y: number): number | undefined;
  readonly tableM?: number;
  readonly windMS: readonly [x: number, y: number];
  readonly reachM?: number;
  bedM(x: number, y: number, fp: number): number;
  spring: SpringWater;
}
export interface RisingSteam {
  lossPerM(x: number, y: number, z: number, fp: number): number;
  readonly lowM: number;
  readonly topM: number;
  readonly middle: readonly [x: number, y: number];
  readonly halfM: number;
  readonly finestM: number;
}
export interface DeadTree { readonly x: number; readonly y: number; readonly tallM: number; readonly lean: readonly [x: number, y: number]; readonly seed: number }
export interface DeadTrees {
  readonly species: string;
  readonly silica?: true;
  standing(x0: number, y0: number, x1: number, y1: number): Iterable<DeadTree>;
}
export interface SiteMaker {
  deadTrees?: DeadTrees;
  steam?: RisingSteam;
  standing?: StandingWater;
  hangs?: HangingRock;
  soils?: { names: string[]; sample: () => ArrayLike<number>; wet?: () => number; exposed?(x: number, y: number, fp: number): number };
  flat(d: Vector3): [x: number, y: number, here: boolean];
  height(x: number, y: number, fp: number): number;
  bed?(x: number, y: number, fp: number): number;
  dressed?(x: number, y: number, fp: number, out: Painting): number;
  within?(x: number, y: number, fp: number, texelM: number): number;
  waterShare?(x: number, y: number, fp: number): number;
  paint(x: number, y: number, z: number, steep: number, fp: number, out: Painting, n?: Vector3): void;
}
export const paints = (um: readonly number[]): Record<string, Float64Array> => Object.fromEntries((Object.keys(SPECTRA) as Material[]).map(k => [k, Float64Array.from(um, x => sample(SPECTRA[k], x))]));
let mats: { of: string; m: Record<string, Float64Array> } | null = null;
export type SiteFault = { kind: 'site'; id: string };
export function siteMaker(id: string, um: readonly number[]): Result<SiteMaker, SiteFault> {
  const of = um.join(); if (mats?.of !== of) mats = { of, m: paints(um) };
  if (isFire(id)) return succeeded(firePlace(id));
  if (isLavaPlace(id)) return succeeded(lavaPlace(id));
  if (isFault(id)) return succeeded(faultPlace(id));
  if (isCrag(id)) return succeeded(cragPlace(id));
  if (isLandKind(id)) return succeeded(landKind(id));
  if (isWater(id)) return succeeded(waterPlace(id));
  if (isLandform(id)) return succeeded(landform(id, mats.m, um.length));
  return failed({ kind: 'site', id });
}
// source: OURS, a place of patterns/ is ready as soon as it is named; the others are made by a core that must be loaded first
export function heightAtHand(id: string): ((d: Vector3) => number | undefined) | undefined {
  if (!isLandKind(id)) return undefined;
  const place = landKind(id), WIDE_M = 1;
  return d => { const [x, y, here] = place.flat(d); return here ? place.height(x, y, WIDE_M) : undefined; };
}
export const siteSoon = (id: string): Loading => isCrag(id) ? cragSoon() : isFault(id) ? faultSoon() : Promise.resolve(succeeded(undefined));
export function recordedSite(id: string, um: readonly number[]): SiteMaker {
  const made = siteMaker(id, um);
  return made.ok ? made.value : broken(`No maker of ground knows the recorded place ${id}`);
}
