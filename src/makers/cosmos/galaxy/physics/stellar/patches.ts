import * as det from '../../../../../core/math/det';
import { risingRamp } from '../../../../../core/math/smooth';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { discStructure, structureAt } from '../gas/flow/disc-structure';

// source: cloud/galaxy-real stellar-disc.ts. Assumed spreads of ln light for stars of 100 Myr to 1 Gyr born in patchy gas and spread by shear, and for older stars perturbed by clouds.
export const PATCH_SPREAD = [.07, .3] as const;
// source: ESTIMATE, as there: half the gas's strain, single complexes a third the size of the gas's patches, another place of the same noise,
// and that noise without its ridges: no star keeps to a thread for so long
const TWIST = .5, FINER = 3, PLACE = [23.7, 41.3] as const;

export type DiscPatches = (r: number, angle: number, cellKpc: number) => readonly [number, number];

export function discPatches(ctx: GalaxyStructureContext): DiscPatches {
  const gas = discStructure(ctx), kpc = ctx.units.kpcPerUnit;
  const stars = { twist: TWIST * gas.twist, offset: [gas.offset[0] + PLACE[0], gas.offset[1] + PLACE[1]] as const, sun: 0, bend: 0, hand: gas.hand };
  return (r, angle, cellKpc) => {
    const log = stars.hand * structureAt(stars, FINER * Math.max(r * kpc, .05), angle, FINER * cellKpc, true, false).shift, shown = risingRamp(.15, .6, r);
    const gain = (spread: number) => det.exp(spread * shown * log - .5 * det.whole((spread * shown), 2));
    return [gain(PATCH_SPREAD[0]), gain(PATCH_SPREAD[1])];
  };
}
