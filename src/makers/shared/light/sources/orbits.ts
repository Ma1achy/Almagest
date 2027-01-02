import { coverOf } from '../../../cosmos/strange/of-body';
import { sub, unit, TAU } from '../../../../core/math/vec';
import { places } from '../../../../universe/systems/orbits/orbit';
import { periodOf, type Body, type StarSystem } from '../../../../universe/systems/record';
import type { Moment } from '../../../../universe/time/clock';
import type { PhysicalLightRecord, Vec3 } from '../records';
import { isEmitterRecord, withoutIncidentReflection } from '../adapters/emit';
import type { CandidateLightSource, EchoReflector } from './records';
import { velocityAt } from './travel';
import { workedEmission, type BuiltLight } from './works';

export const orbitPosition = (system: StarSystem, id: string) => (time: Moment) => places(system, time).get(id)!;

export function orbitSources(system: StarSystem, members: readonly { body: Body; record: PhysicalLightRecord }[],
  observerId: string, primaryId: string | undefined, moment: Moment, positions: ReadonlyMap<string, Vec3>, built?: BuiltLight) {
  const candidates: CandidateLightSource[] = [];
  const reflectors: EchoReflector[] = [];
  const at = (id: string) => orbitPosition(system, id);
  for (const { body, record } of members) {
    const { id, radius } = body;
    const positionAt = at(id);
    const sunDir = primaryId ? unit(sub(positions.get(primaryId)!, positions.get(id)!)) : undefined;
    const world = isEmitterRecord(record) && record.family === 'worlds-day-night';
    const address = world ? withoutIncidentReflection(record) : record;
    candidates.push({ id, address, radiusM: radius, covers: coverOf(system, body, moment), positionAt, sunDir, emission: workedEmission(address, id, built) });
    if (world && id !== observerId) {
      reflectors.push({ id, address: record, positionAt, crossSectionAreaM2: Math.PI * radius ** 2, mode: 'reflect' });
    }
  }
  const pair = system.pairs.find(p => p.members.includes(observerId));
  const periodS = periodOf(system, pair?.id ?? observerId);
  const observerVelocityMS = Number.isFinite(periodS) ? velocityAt(at(observerId), moment, periodS / TAU) : undefined;
  return { candidates, reflectors, observerId, observerVelocityMS };
}
