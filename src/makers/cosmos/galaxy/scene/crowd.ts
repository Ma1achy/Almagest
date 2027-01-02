import * as det from '../../../../core/math/det';
import { stellarBudget } from '../physics/galaxy-model';
import { evalLocalGalaxyDensity3D } from '../subsystems/stars/starfield/sampling';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { galaxyScale } from './units';

/** Mean mass of a star, suns, with the dim and the dead (Kroupa 2001, about .5). */
const MEAN = .5, RINGS = 40, WAYS = 12, HIGH = 20;
export const starCountOf = (ctx: GalaxyStructureContext) => stellarBudget(ctx.params).stellarMass / MEAN;
const kept = new WeakMap<GalaxyStructureContext, number>();
function unit(ctx: GalaxyStructureContext): number {
  let k = kept.get(ctx);
  if (k !== undefined) return k;
  let sum = 0;
  const at = (i: number, n: number, far: number) => far * (det.expm1(4 * i / n) / det.expm1(4));
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < WAYS; j++) for (let h = 0; h < 2 * HIGH; h++) {
    const r0 = at(i, RINGS, 5), r1 = at(i + 1, RINGS, 5), z0 = at(h >> 1, HIGH, 3), z1 = at((h >> 1) + 1, HIGH, 3), r = (r0 + r1) / 2, a = 2 * Math.PI * (j + .5) / WAYS;
    sum += evalLocalGalaxyDensity3D(ctx, r * det.cos(a), r * det.sin(a), (h & 1 ? -1 : 1) * (z0 + z1) / 2).totalDens * Math.PI * (r1 * r1 - r0 * r0) / WAYS * (z1 - z0);
  }
  k = sum > 0 ? starCountOf(ctx) / sum / det.whole((galaxyScale(ctx.params) * 1000), 3) : 0;
  kept.set(ctx, k); return k;
}
export const starsPerPc3 = (ctx: GalaxyStructureContext, at: readonly number[]) => unit(ctx) * evalLocalGalaxyDensity3D(ctx, at[0]!, at[1]!, at[2]!).totalDens;
// source: Spec.crowd, quarters of a decade above 0.001 stars per cubic parsec.
export function crowdAt(ctx: GalaxyStructureContext, at: readonly number[]): number {
  const n = starsPerPc3(ctx, at);
  return n > .001 ? Math.min(31, Math.round(4 * det.log10(n / .001))) : 0;
}
