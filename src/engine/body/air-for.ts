import { Kept } from './kept';
import { noteFault } from '../../core/spawn';
import { airOver, airSteps, type AirParts } from './air';
import { type Bands } from './frame';
import type { V3 } from '../../core/sunlight';
import type { Sphere } from './scene';

/** How far into the infrared gas and grains scatter: all the way where the air's own glow is known, as on a living planet (kinds/planet/living/gas.ts). */
export const reach = (s: Sphere) => s.planet ? 1e7 : undefined;
export const AIRS = new Kept<AirParts>(6), airKey = (s: Sphere, bands: Bands) => JSON.stringify([s.air, s.radiusM, s.gravity, bands, ...s.planet ? [reach(s)] : []]), airWork = (s: Sphere, bands: Bands) => () => airSteps(s.air!, s.radiusM, s.gravity!, bands, reach(s));

/** The tables of a sphere's air for whoever else lights things in it. Null while they are not there: they are then made in slices, never here at once, and `ready` is told; not where they cannot be made. */
export function airFor(s: Sphere, bands: Bands, ground: V3, ready?: () => void): Float32Array<ArrayBuffer> | null {
  const kept = AIRS.peek(airKey(s, bands));
  if (!kept) AIRS.soon(airKey(s, bands), airWork(s, bands)).then(ready, (e: unknown) => noteFault(`The air of ${s.id} could not be laid out.`, e instanceof Error ? e.stack ?? e.message : String(e)));
  return kept ? airOver(kept, ground) : null;
}
