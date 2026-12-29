import type { Body } from '../../../../universe/systems/record';
import type { Sphere } from '../scene';

export const ringReachM = (body: Body) => body.ring?.depth ? body.ring.outer : 0;

export function ringPart(body: Body): Pick<Sphere, 'ring'> {
  if (!body.ring || !(body.ring.depth > 0)) return {};
  return { ring: { ...body.ring, kelvin: Math.max(body.warmth, 20) } };
}
