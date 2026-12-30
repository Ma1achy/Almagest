import { risingRamp } from '../../../../../core/math/smooth';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { discStructure, structureAt } from '../gas/flow/disc-structure';

// source: cloud/galaxy-real stellar-disc.ts. Stars of 100 Myr to 1 Gyr were born in gas as patchy as today's and have spread along the shear since; the old ones answer only to the clouds' pull. Spreads of ln light, assumed there
export const PATCH_SPREAD = [.07, .3] as const;
// source: ESTIMATE, as there: half the gas's strain, single complexes a third the size of the gas's patches, and another place of the same noise
const TWIST = .5, FINER = 3, PLACE = [23.7, 41.3] as const;

export type DiscPatches = (r: number, angle: number, cellKpc: number) => readonly [number, number];

export function discPatches(ctx: GalaxyStructureContext): DiscPatches {
  const gas = discStructure(ctx), kpc = ctx.units.kpcPerUnit;
  const stars = { twist: TWIST * gas.twist, offset: [gas.offset[0] + PLACE[0], gas.offset[1] + PLACE[1]] as const, sun: 0 };
  return (r, angle, cellKpc) => {
    const { log } = structureAt(stars, FINER * Math.max(r * kpc, .05), angle, FINER * cellKpc, false), shown = risingRamp(.15, .6, r);
    const gain = (spread: number) => Math.exp(spread * shown * log - .5 * (spread * shown) ** 2);
    return [gain(PATCH_SPREAD[0]), gain(PATCH_SPREAD[1])];
  };
}
