import { failed, succeeded, type Result } from '../../../../core/result';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import type { Moment } from '../../../../universe/time/clock';
import type { Vec3 } from '../records';
import type { OccluderSphere } from '../sources';
import type { CandidateLightSource } from './records';
import { solveRetardedDirect, type LightLeg } from './travel';

interface Paths {
  readonly legs: Map<string, LightLeg>;
  readonly occluders: OccluderSphere[];
}

export function pathsTo(candidates: readonly CandidateLightSource[], positionM: Vec3, moment: Moment,
  velocityMS?: Vec3, receiverId?: string): Result<Paths, LightFault> {
  const legs = new Map<string, LightLeg>();
  const occluders: OccluderSphere[] = [];
  for (const source of candidates) {
    if (legs.has(source.id)) return failed({ kind: 'invalid-address', address: source.id, why: 'Use one source per lamp id.' });
    const leg = solveRetardedDirect(positionM, moment, source.positionAt, velocityMS);
    if (!leg.ok) return leg;
    legs.set(source.id, leg.value);
    if (source.id !== receiverId && source.radiusM && source.radiusM > 0) {
      occluders.push({ id: source.id, positionM: leg.value.sourcePosM, radiusM: source.radiusM, ...source.covers });
    }
  }
  return succeeded({ legs, occluders });
}
