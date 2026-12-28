import * as det from '../../core/math/det';
import type { Vec3 } from '../interface';
import { SUN } from '../time/light';
import type { Seen } from '../sky/index';

// source: dark-matter-scene.ts, boundary between the nearby haloes and the web.
export const NEAR_MPC = 2.3;
export interface Neighbour { key: string; atKpc: Vec3; axis: Vec3; mr: number; satellite: boolean }

export function companions(list: readonly Seen[], host: string, centreMpc: Vec3, axes: readonly Vec3[], scale: number): Neighbour[] {
  const near: Neighbour[] = [];
  const rotate = (p: Vec3) => axes.map(a => a[0]*p[0] + a[1]*p[1] + a[2]*p[2]) as Vec3;
  for (const s of list) {
    if (s.key === host) continue;
    const offset = s.at.map((x, i) => (x - centreMpc[i]!) * scale) as Vec3;
    if (det.hypot(...offset) > NEAR_MPC) continue;
    const mr = SUN - 2.5 * det.log10(s.light[4]! * (scale * scale));
    const atKpc = rotate(offset).map(x => x * 1000) as Vec3;
    near.push({ key: s.key, mr, atKpc, axis: rotate(s.axis), satellite: s.satellite && s.key.startsWith(host + '/') });
  }
  return near.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}
