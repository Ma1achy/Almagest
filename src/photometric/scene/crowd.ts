/** How close stars stand to each other at a place of a galaxy: by the density its star field is drawn with, brought to the number of stars that its mass makes. */
import { stellarBudget } from '../physics/galaxy-model';
import { evalLocalGalaxyDensity3D, placedStarDensity } from '../subsystems/stellar-density';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { galaxyScale } from './units';

/** Mean mass of a star, suns, with the dim and the dead (Kroupa 2001, about .5). */
const MEAN = .5, RINGS = 40, WAYS = 12, HIGH = 20;
const kept = new WeakMap<GalaxyStructureContext, number>();
/** Stars a cubic parsec where the field's density is 1. */
function unit(ctx: GalaxyStructureContext): number {
  let k = kept.get(ctx);
  if (k !== undefined) return k;
  let sum = 0;
  // Rings and layers widen outwards: the bulge and the plane hold most of it.
  const at = (i: number, n: number, far: number) => far * (Math.expm1(4 * i / n) / Math.expm1(4));
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < WAYS; j++) for (let h = 0; h < 2 * HIGH; h++) {
    const r0 = at(i, RINGS, 5), r1 = at(i + 1, RINGS, 5), z0 = at(h >> 1, HIGH, 3), z1 = at((h >> 1) + 1, HIGH, 3), r = (r0 + r1) / 2, a = 2 * Math.PI * (j + .5) / WAYS;
    sum += evalLocalGalaxyDensity3D(ctx, r * Math.cos(a), r * Math.sin(a), (h & 1 ? -1 : 1) * (z0 + z1) / 2).totalDens * Math.PI * (r1 * r1 - r0 * r0) / WAYS * (z1 - z0);
  }
  k = sum > 0 ? stellarBudget(ctx.params).stellarMass / MEAN / sum / (galaxyScale(ctx.params) * 1000) ** 3 : 0;
  kept.set(ctx, k); return k;
}
/** As a star's record keeps it (`Spec.crowd`): quarters of a decade over a thousandth of a star a cubic parsec. */
export function crowdAt(ctx: GalaxyStructureContext, at: readonly number[]): number {
  const x = at[0]!, y = at[1]!, z = at[2]!;
  const n = ctx.galaxies ? ctx.galaxies.reduce((sum, g) => {
    const scale = galaxyScale(g.ctx.params) / galaxyScale(ctx.params);
    return sum + unit(g.ctx) * placedStarDensity(g, x, y, z).totalDens * scale ** 3;
  }, 0) : unit(ctx) * evalLocalGalaxyDensity3D(ctx, x, y, z).totalDens;
  return n > .001 ? Math.min(31, Math.round(4 * Math.log10(n / .001))) : 0;
}
