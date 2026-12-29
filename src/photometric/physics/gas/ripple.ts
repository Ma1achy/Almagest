/**
 * Height of a disc's cold layer over its mid-plane, scene units: clouds do not lie on one plane, so RIPPLE of the
 * molecular layer's rms height is displacement of whole patches (disc-structure.ts). The gas maps and the stars born
 * in the layer read it. Zero in the Milky Way's scene, whose plane is measured, and in the accepted look. GPU twin: gas-maps.wgsl finish.
 */
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { isAccepted } from '../../generator';
import { discStructure, RIPPLE, structureAt } from './disc-structure';
import type { AnalyticDiscGas } from './gas-field';
import { verticalAt } from './vertical';

type Tables = AnalyticDiscGas['tables'];
/** Farther than this (rms) a flaring outer layer is bent by the warp, not torn; it also bounds the slab the march searches. Assumed. */
const MOST_KPC = .09;
/** rms of it at `kpc`. */
export const rippleHeight = (t: Tables | undefined, kpc: number) =>
  t?.vertical && t.profiles && t.profiles.ring === undefined ? Math.min(MOST_KPC, RIPPLE * verticalAt(t.vertical, kpc).H2.rms / 1000) / t.kpcPerUnit : 0;
export function layerRipple(ctx: GalaxyStructureContext, kpc: number, phi: number, cell = 0): number {
  if (isAccepted(ctx.params)) return 0;
  const h = rippleHeight(ctx.gas?.tables, kpc);
  return h ? h * structureAt(discStructure(ctx), Math.max(kpc, .05), phi, cell).shift : 0;
}
