import { groupsPlaced } from '../index';
import { stellarLight as today } from '../../scene/populations';
import { stellarLight as before } from './populations';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../types';

/**
 * The accepted look's stars for procedural.ts, by its own shares of light: smooth disc, bar, bulge and halo as in f69cebb74, star
 * clusters and regions as in the 23 December showcase, which came after it and draws the regions from near.
 */
export { emitDiffuseStellarSubsystem } from './diffuse-stellar';
export { emitHiiNebulaeSubsystem } from './hii-nebulae';
export { hiiRegions } from './hii-regions';
export { emitStarClustersSubsystem } from './star-clusters';
export { youngGroups } from './young-stars';

/**
 * Its shares of light. With the groups placed (generator/index.ts) the young stars' and regions' are by the gas that forms them, as today, and
 * the rest by the old shares: all stars under 100 Myr are laid with their associations, for the smooth disc has no place for them. A galaxy without
 * gas maps has no map to spread them over: they would all stand in a few hundred clusters, and it keeps the old shares.
 */
export function stellarLight(p: ProceduralGalaxyParams, ctx: GalaxyStructureContext) {
  const old = before(p, ctx);
  if (!ctx.gas || !groupsPlaced(p)) return old;
  const now = today(p, ctx), ob = now.ob + now.dispersed;
  // The old field held what had left its associations; it gives way to what is now counted young.
  const field = Math.max(0, old.field + old.ob + old.hii - ob - now.hii);
  return { ...old, ob, hii: now.hii, dispersed: 0, field, diffuse: 1 - old.resolved - ob - now.hii - old.gc - old.agn };
}
