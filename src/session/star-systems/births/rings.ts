import { attemptAsync, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { SystemAgeState } from '../../../universe/ages/system';
import type { RingOriginRecord } from '../../../universe/births/gives';
import { datedFrom } from '../../../universe/systems/dated';
import type { StarSystem } from '../../../universe/systems/record';

export async function ringsAt(take: Take, asked: PlaceAsked, date: SystemAgeState): Promise<Answer<readonly RingOriginRecord[]> | undefined> {
  if (date.formation) return succeeded(date.formation.rings);
  if (!date.system.bodies.some(body => body.ring)) return;
  const births = await take('births');
  if (!births.ok) return births;
  const read = await attemptAsync(() => births.value.of(asked), why => ({ kind: 'not-loaded', face: 'births', why: String(why) } as const));
  if (!read.ok) return read;
  return read.value.ok ? succeeded(read.value.value.rings) : read.value;
}

export function withDatedRings(system: StarSystem, found: Answer<readonly RingOriginRecord[]>): StarSystem {
  if (!system.bodies.some(body => body.ring)) return system;
  const rings = found.ok ? new Map(found.value.map(ring => [ring.hostBodyId, ring])) : undefined;
  const bodies = system.bodies.map(body => {
    if (!body.ring) return body;
    const origin = rings?.get(body.id);
    if (!origin) { const { ring: _ring, ...bare } = body; return bare; }
    const ring = { ...body.ring, inner: origin.innerM, outer: origin.outerM,
      depth: origin.opticalDepth, ice: origin.matter.waterIceShare, origin };
    return { ...body, ring };
  });
  return datedFrom(system, { ...system, bodies });
}
