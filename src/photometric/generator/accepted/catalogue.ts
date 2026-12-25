/** The accepted look's stars for procedural.ts: its smooth disc, bar, bulge and halo. What is young is laid as in every galaxy, in its gas. */
import { stellarLight as today } from '../../scene/populations';
import { stellarLight as before } from './populations';
import { stellarBudget } from '../../physics/galaxy-model';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../types';

export { emitDiffuseStellarSubsystem } from './diffuse-stellar';

/**
 * Its light: the young stars' and regions' by the gas that forms them, as today; the rest as in the pictures it was accepted from
 * (physics/galaxy-model.ts acceptedLight adds the first to the second). All stars under 100 Myr are laid with their associations, for the
 * smooth disc has no place for them. A galaxy without gas maps (each one in a merger) has no map to spread them over: they would all
 * stand in a few hundred clusters, and it keeps the old shares.
 */
export function stellarLight(p: ProceduralGalaxyParams, ctx: GalaxyStructureContext) {
  if (!ctx.gas) return before(p, ctx);
  const budget = stellarBudget(p), f = budget.before ?? 1, old = before({ ...p, intrinsicLum1e6LsunR: p.intrinsicLum1e6LsunR * f }, ctx), now = today(p, ctx);
  const ob = now.ob + now.dispersed, gc = old.gc * f, agn = old.agn * f, { resolved, hii } = now;
  return { ...old, ...budget, ob, hii, gc, agn, resolved, dispersed: 0, field: old.field * f, diffuse: 1 - resolved - ob - hii - gc - agn };
}
