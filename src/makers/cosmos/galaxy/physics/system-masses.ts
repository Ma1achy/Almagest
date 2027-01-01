import { positionAt, type Frame } from '../../../../core/physics/frames/coordinates';
import type { StarPlace } from '../../../../universe/address';
import { placeKey } from '../../../../universe/address/place-key';
import { outward } from '../../../../universe/systems/orbits/outward';
import { places } from '../../../../universe/systems/orbits/orbit';
import type { StarSystem } from '../../../../universe/systems/record';
import type { Moment } from '../../../../universe/time/clock';
import { stellarHole } from '../../holes/stellar';
import type { GravityMass } from './gives';

export function systemMasses(system: StarSystem, { galaxy, star }: { readonly galaxy: string; readonly star: StarPlace }, frame: Frame, moment: Moment): GravityMass[] {
  const where = places(system, moment), inScene = outward(system);
  return system.bodies.filter(body => body.mass > 0).map((body): GravityMass => ({
    address: placeKey({ galaxy, star, body: body.id }), place: positionAt(frame, inScene(where.get(body.id)!)), massKg: body.mass,
    profile: stellarHole(body) ? { kind: 'hole' } : { kind: 'opaque-sphere', radiusM: body.radius },
  })).sort((a, b) => b.massKg - a.massKg);
}
