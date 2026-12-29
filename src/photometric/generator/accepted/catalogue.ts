/** The accepted look's stars for procedural.ts: its smooth disc, bar, bulge and halo. What is young is laid as in every galaxy, in its gas. */
import { stellarLight as today } from '../../scene/populations';
import { stellarLight as before } from './populations';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../types';

export { emitDiffuseStellarSubsystem } from './diffuse-stellar';

/**
 * Its light: the young stars' and regions' by the gas that forms them, as today; the rest by the old shares.
 * All stars under 100 Myr are laid with their associations, for the smooth disc has no place for them. A galaxy without gas maps
 * (each one in a merger) has no map to spread them over: they would all stand in a few hundred clusters, and it keeps the old shares.
 */
export function stellarLight(p: ProceduralGalaxyParams, ctx: GalaxyStructureContext) {
  const old = before(p, ctx);
  if (!ctx.gas) return old;
  const now = today(p, ctx), ob = now.ob + now.dispersed;
  // The old field held what had left its associations; it gives way to what is now counted young.
  const field = Math.max(0, old.field + old.ob + old.hii - ob - now.hii);
  return { ...old, ob, hii: now.hii, dispersed: 0, field, diffuse: 1 - old.resolved - ob - now.hii - old.gc - old.agn };
}
