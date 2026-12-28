import { groundMatterCode, type GroundPlace } from '../../../../engine/render/matter/surface/ground';
import groundMatterWgsl from './ground/matter.wgsl?raw';
import type { TracePart } from '../../../../engine/render/worlds/trace-part.gpu';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';

export const closePart: TracePart = { id: 'close', module: groundMatterCode(groundMatterWgsl), at: { lie: 'o = ground_near(o, off);' } };
export const placeOf = (s: Pick<Sphere, 'land' | 'air'>): GroundPlace => ({ seed: s.land!.seed, gravity: s.land!.gravity, ageGyr: s.land!.oldestGyr, air: !!s.air, rainMm: s.land!.planet && s.land!.planet.water > 0 ? 2 : 0 });
