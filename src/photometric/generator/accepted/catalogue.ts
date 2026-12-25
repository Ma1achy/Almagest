/** The accepted look's stars for procedural.ts, all as in f69cebb74: its smooth disc, bar, bulge and halo, its clusters and its compact regions, by its own shares of light. */
import { SplatBufferWriter } from '../../subsystems/writer';
import { emitStarClustersSubsystem, type ObRootDonor } from './star-clusters';
import type { ObRootDonor as Now } from '../../subsystems/star-clusters';

export { emitDiffuseStellarSubsystem } from './diffuse-stellar';
export { emitHiiNebulaeSubsystem } from './hii-nebulae';
export { stellarLight } from './populations';

/** Its star clusters, and the births they stand for in the form later parts read. */
export function emitClusters(writer: SplatBufferWriter, ctx: Parameters<typeof emitStarClustersSubsystem>[1], budget: Parameters<typeof emitStarClustersSubsystem>[2], capture?: { sceneRevision: string; records: Now[] }): void {
  const records: ObRootDonor[] = [];
  emitStarClustersSubsystem(writer, ctx, budget, capture && { sceneRevision: capture.sceneRevision, records });
  capture?.records.push(...records.map(d => ({ ...d, movedHr: [0, 0, 0] as const, birthMsun: 0, ageMyr: Math.max(0, 10 ** (d.logAgeYr - 6) - 1) })));
}
