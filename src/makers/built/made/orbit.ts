import { failed, succeeded, type Result } from '../../../core/result';
import type { Item } from '../../shared/records/things';
import type { Quat } from '../../../core/physics/matter/types';
import type { Vector3 } from '../../../core/physics/matter/types';
import { orbitWay } from '../ways/way';
import type { StarSystem } from '../../../universe/systems/record';

const ALONG: Quat = [0, 0, -Math.SQRT1_2, Math.SQRT1_2];
export function onOrbit(
  s: StarSystem,
  about: string,
  frame: string,
  o: { heightM: number; incRad: number; node?: number; phase?: number },
  flip: (v: readonly number[]) => Vector3,
  craft: 'station' | 'ship',
): Result<Item<unknown>['place'], { kind: 'orbit-body'; about: string }> {
  const world = s.bodies.find(b => b.id === about);
  if (!world) return failed({ kind: 'orbit-body', about });
  return succeeded<Item<unknown>['place']>({
    frame,
    offset: [0, 0, 0],
    turn: craft === 'station' ? ALONG : [0, 0, 0, 1],
    way: orbitWay(
      s, about,
      { a: world.radius + o.heightM, e: 0, inc: o.incRad, node: o.node ?? 0, peri: 0, phase: o.phase ?? 0 },
      flip,
      craft === 'station' ? 'world' : 'push',
    ),
  });
}
