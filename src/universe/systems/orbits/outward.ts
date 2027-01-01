import { cos, sin } from '../../../core/math/det';
import { acos, Chance } from '../chance';
import type { StarSystem, Vector3 } from '../record';

export function outward(system: StarSystem): (v: readonly number[]) => Vector3 {
  const chance = new Chance(system.spec.seed >>> 0, 0x5afe), tip = acos(1 - 2 * chance.u(0, 0, 0)), node = 2 * Math.PI * chance.u(0, 0, 1);
  const st = sin(tip), ct = cos(tip), sn = sin(node), cn = cos(node);
  return v => { const x = v[0]!, y = v[1]!, z = v[2]!; return [cn * x - sn * ct * y + sn * st * z, sn * x + cn * ct * y - cn * st * z, st * y + ct * z]; };
}
