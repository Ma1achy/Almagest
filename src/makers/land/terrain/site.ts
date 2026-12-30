import { broken, failed, succeeded, type Result } from '../../../core/result';
import type { Vector3 } from '../surfaces/core.ts';
import { SPECTRA, sample, type Material } from '../surfaces/materials.ts';
import type { HangingRock } from './hanging.ts';
import { isLandform, landform } from './landforms/place.ts';
import { firePlace, isFire } from './landforms/fire/place.ts';
import { isLavaPlace, lavaPlace } from './lava-places/place.ts';
import { cragPlace, isCrag } from './crags/place.ts';
import { faultPlace, isFault } from './faults/place.ts';
import type { Lamp } from './lava-places/heat.ts';
import { isLandKind, landKind } from './patterns/place.ts';
import { isWater, waterPlace } from './landforms/water/place.ts';

export interface Painting { sent: Float64Array; rough: number; soil: boolean; water?: number; closed?: number; warm?: number; open?: number; lamp?: Lamp; gloss?: number }
export interface SiteMaker {
  hangs?: HangingRock;
  soils?: { names: string[]; sample: () => Float64Array };
  flat(d: Vector3): [x: number, y: number, here: boolean];
  height(x: number, y: number, fp: number): number;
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
export function recordedSite(id: string, um: readonly number[]): SiteMaker {
  const made = siteMaker(id, um);
  return made.ok ? made.value : broken(`No maker of ground knows the recorded place ${id}`);
}
