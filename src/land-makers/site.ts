/**
 * The old landforms, each a piece of ground on a plane of its own that goes on for ever, laid on a round world as their picture makers laid them. One face to the engine for all families:
 * where a direction lies on the plane, how high the ground is seen from above, and what it is made of there.
 */
import type { V3 } from './planet-surfaces/core.ts';
import { SPECTRA, sample, type Material } from './planet-surfaces/materials.ts';
import { isLandform, landform } from './landforms/place.ts';
import { firePlace, isFire } from './landforms-fire/place.ts';
import { isWater, waterPlace } from './landforms-water/place.ts';

/** `water`: share that is a liquid's mirror, over what `sent` shows through it; `closed`: how much of the sky things too small for the page hide; `warm`: K, where it glows by itself. */
export interface Painting { sent: Float64Array; rough: number; soil: boolean; water?: number; closed?: number; warm?: number }
export interface SiteMaker {
  /** Of a direction on the world's old axes: x, y, m, and whether it is on this side of the world. */
  flat(d: V3): [x: number, y: number, here: boolean];
  height(x: number, y: number, fp: number): number;
  paint(x: number, y: number, z: number, steep: number, fp: number, out: Painting): void;
}
/** Reflectance of the shared materials at `um`. */
export const paints = (um: readonly number[]): Record<string, Float64Array> => Object.fromEntries((Object.keys(SPECTRA) as Material[]).map(k => [k, Float64Array.from(um, x => sample(SPECTRA[k], x))]));
let mats: { of: string; m: Record<string, Float64Array> } | null = null;
export function siteMaker(id: string, um: readonly number[]): SiteMaker {
  const of = um.join(); if (mats?.of !== of) mats = { of, m: paints(um) };
  if (isFire(id)) return firePlace(id);
  if (isWater(id)) return waterPlace(id);
  if (isLandform(id)) return landform(id, mats.m, um.length);
  throw new Error(`No maker of ground knows the place ${id}`);
}
