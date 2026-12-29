import type { GroundPlace } from '../../../../engine/render/matter/surface/ground';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';

export const placeOf = (s: Pick<Sphere, 'land' | 'air'>): GroundPlace => ({ seed: s.land!.seed, gravity: s.land!.gravity, ageGyr: s.land!.oldestGyr, air: !!s.air, rainMm: s.land!.planet && s.land!.planet.water > 0 ? 2 : 0 });
