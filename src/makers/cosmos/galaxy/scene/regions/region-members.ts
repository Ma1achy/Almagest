import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { clusterStars } from './cluster-stars';
import type { HiiCluster } from './population';

type Member = { c: HiiCluster; s: ReturnType<typeof clusterStars>['stars'][number] };
const ranks = new WeakMap<GalaxyStructureContext, Member[]>();

export function regionMembers(ctx: GalaxyStructureContext) {
  const { hii, gas } = ctx;
  if (!hii || !gas || ctx.params.enableCameraStars === false) return [];
  const saved = ranks.get(ctx);
  if (saved) return saved;
  const seed = ctx.params.seed >>> 0, pc = 1000 * gas.kpcPerUnit;
  const all = hii.clusters.flatMap(c => clusterStars(c, seed, pc, ctx.hand).stars.map(s => ({ c, s })));
  all.sort((a, b) => a.s.key - b.s.key);
  ranks.set(ctx, all);
  return all;
}
