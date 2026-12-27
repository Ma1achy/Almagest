import { groupsPlaced } from './index';
import { stellarLight as today } from '../scene/stellar/populations';
import { stellarLight as before } from './populations';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../types';

// source: commit f69cebb74 and 23 Dec showcase
export { emitDiffuseStellarSubsystem } from './diffuse-stellar';
export { emitHiiNebulaeSubsystem } from './gas/hii-nebulae';
export { hiiRegions } from './gas/hii-regions';
export { emitStarClustersSubsystem } from './star-clusters';

export function stellarLight(p: ProceduralGalaxyParams, ctx: GalaxyStructureContext) {
  const old = before(p, ctx);
  if (!ctx.gas || !groupsPlaced(p)) return old;
  const now = today(p, ctx), ob = now.ob + now.dispersed;
  const field = Math.max(0, old.field + old.ob + old.hii - ob - now.hii);
  return { ...old, ob, hii: now.hii, dispersed: 0, field, diffuse: 1 - old.resolved - ob - now.hii - old.gc - old.agn };
}
