import type { Answer } from '../../../../../../../universe/address/faces';
import { len, sub } from '../../../../../../../core/math/vec';
import { parsecM } from '../../../../../../../core/physics/constants';
import { failed, succeeded } from '../../../../../../../core/result';
import type { FindReading, FindRequest } from '../../../../../../../universe/address/find';

export async function findClusters(ask: FindRequest): Promise<Answer<FindReading>> {
  const tree = await ask.at('star-tree', { address: ask.parts.galaxy, moment: ask.moment });
  if (!tree.ok) return tree;
  if (!tree.value.branches) return failed({ kind: 'part-not-in-yet', what: 'stellar clusters in ' + ask.parts.galaxy });
  const { clusters } = tree.value.branches;
  const nearby = clusters.filter(cluster => len(sub(cluster.atPc, ask.centrePc)) <= ask.radiusPc)
    .sort((a, b) => len(sub(a.atPc, ask.centrePc)) - len(sub(b.atPc, ask.centrePc)));
  return succeeded({ matches: nearby.slice(0, ask.budget).map(cluster => ({
    address: cluster.address, atPc: cluster.atPc, radiusM: cluster.radiusPc * parsecM,
    why: `${cluster.kind.replace('-', ' ')} with ${cluster.count} stars.`,
  })), examined: clusters.length, truncated: nearby.length > ask.budget });
}
