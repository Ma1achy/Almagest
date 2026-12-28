import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { type Moment, window, steps } from '../../../../universe/time/clock';
import { DAY } from '../../../../universe/systems/record';
import { Chance } from '../../../../universe/systems/chance';

export const PROMS = 14;
export interface Prominence { mid: Vector3; ax: Vector3; long: number; high: number; wide: number; tilt: number; seed: number }
// source: Filaments and prominences (scenes.py, `proms`): mostly at middle latitudes, leaning as the old fields do. They stand for about a month of 27 days, then others; the chance is ours.
export function prominences(s: Sphere, t: Moment): Prominence[] {
  const w = window(t, steps(27 * DAY)), c = new Chance(s.star!.seed >>> 0, Number(BigInt.asUintN(32, w.number)) ^ 0x7072_6f6d); let k = 0; const even = (a: number, b: number) => a + (b - a) * c.u(1, k++), n = () => c.n(2, k++);
  return Array.from({ length: PROMS }, () => {
    const lat = (c.u(1, k++) < .5 ? -1 : 1) * even(18, 62) * Math.PI / 180, lon = even(0, 2 * Math.PI), mid: Vector3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], e: Vector3 = [-Math.sin(lon), Math.cos(lon), 0], up: Vector3 = [mid[1] * e[2] - mid[2] * e[1], mid[2] * e[0] - mid[0] * e[2], mid[0] * e[1] - mid[1] * e[0]], a = .35 * n() - Math.sign(lat) * .3;
    return { mid, ax: e.map((x, i) => x * Math.cos(a) + up[i]! * Math.sin(a)) as Vector3, long: even(.12, .5), high: even(.045, .11), wide: even(.006, .011), seed: 1 + Math.floor(9998 * c.u(1, k++)), tilt: .25 * n() };
  });
}
