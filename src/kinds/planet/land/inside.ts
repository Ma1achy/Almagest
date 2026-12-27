/**
 * What the heat inside a dry world did to its face: wide swells over rising rock, the shield volcanoes on them, and the rift that opened where the swell tore the crust. The first dry world
 * (cloud/planet-land-2) had one of each at places that were typed in; here every world has its own, from its seed, its pull and its age. That first one is kept as it was.
 */
import { bellDraw, childOf, draw } from '../../../core/chain';
import type { V3 } from '../../../core/light/sunlight';
import { add, cross, dot, scale, unit } from '../../../makers/land/noise';

export interface Shield { at: V3; /** m */ height: number; /** radians */ radius: number }
export interface Swell { at: V3; /** m */ high: number; /** radians */ wide: number }
/** `pole`: of the great circle that it follows; `ahead`: along it, a quarter turn from `from`. `wide`: half its width, radians; `begins`, `ends`: radians from its swell. */
export interface Rift { pole: V3; from: V3; ahead: V3; deep: number; wide: number; begins: number; /** From here on it narrows. */ closes: number; ends: number }
export interface Inside { swells: readonly Swell[]; shields: readonly Shield[]; rift: Rift | null; /** Where the young lowlands lie. */ low: V3 }

const sideways = (at: V3): [V3, V3] => { const east = unit(cross(Math.abs(at[2]) < 0.95 ? [0, 0, 1] : [1, 0, 0], at)); return [east, cross(at, east)]; };
const rifted = (at: V3, north: number, more: Pick<Rift, 'deep' | 'wide' | 'begins' | 'closes' | 'ends'>, way = 1): Rift => { const [e, n] = sideways(at), pole = unit(cross(at, unit(add(scale(e, way), scale(n, north))))); return { pole, from: at, ahead: unit(cross(pole, at)), ...more }; };
const FIRST_AT = unit([-0.62, -0.75, 0.12]);
/** The world of the old pictures. */
export const FIRST: Inside = {
  swells: [{ at: FIRST_AT, high: 5600, wide: 0.62 }],
  shields: [[-0.46, 0.3, 15500, 0.088], [-0.05, -0.12, 11500, 0.062], [0.03, 0.05, 10500, 0.058], [0.12, 0.22, 11000, 0.064], [-0.1, 0.62, 5200, 0.12]].map(([x, y, height, radius]) => { const [e, n] = sideways(FIRST_AT); return { at: unit(add(FIRST_AT, add(scale(e, x!), scale(n, y!)))), height: height!, radius: radius! }; }),
  rift: rifted(FIRST_AT, -0.12, { deep: 6800, wide: 0.028, begins: 0.3, closes: 0.9, ends: 1.32 }), low: unit([0.25, -0.1, 0.95]),
};
const anywhere = (seed: number, use: string, i = 0): V3 => { const z = 2 * draw(seed, `${use}-z`, i) - 1, a = 2 * Math.PI * draw(seed, `${use}-a`, i), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
/**
 * `world`: its seed in the chain; `gravity`, m s-2. Weight keeps mountains low: as high as the first world's at its pull, half as high at twice that. A small world cooled before its rock could rise:
 * under some 2 m s-2 nothing swells. How many and how large within that is chance (OURS: one world, Mars, is all there is to go by).
 */
export function insideOf(world: number, gravity: number): Inside {
  const s = childOf(world, 'land'), light = Math.min(1, 3.71 / gravity), warm = Math.min(Math.max((gravity - 1.6) / 1.6, 0), 1), swells: Swell[] = [], shields: Shield[] = [], low = anywhere(s, 'inside.low');
  const many = draw(s, 'inside.many') < 0.35 * (1 - warm) ? 0 : Math.round(warm * (0.7 + 1.9 * draw(s, 'inside.swells')));
  for (let i = 0; i < many; i++) {
    // No two over one another: the farthest of a few throws from those that are there.
    const at = Array.from({ length: i ? 6 : 1 }, (_, k) => anywhere(s, 'inside.at', 16 * i + k)).reduce((a, b) => Math.max(...swells.map(w => dot(w.at, b)), -1) < Math.max(...swells.map(w => dot(w.at, a)), -1) ? b : a), size = i ? 0.35 + 0.4 * draw(s, 'inside.size', i) : 0.6 + 0.4 * draw(s, 'inside.size', i), [e, n] = sideways(at), high = 5600 * size * light;
    swells.push({ at, high, wide: 0.62 * (0.55 + 0.45 * size) });
    for (let k = 0, all = Math.round(1 + 7 * size * draw(s, 'inside.shields', i)); k < all; k++) { const j = 16 * i + k, tall = draw(s, 'inside.tall', j) ** 1.4, radius = (0.045 + 0.05 * tall) * (0.8 + 0.5 * draw(s, 'inside.flat', j)), mid = unit(add(at, add(scale(e, 0.3 * size * bellDraw(s, 'inside.east', j)), scale(n, 0.3 * size * bellDraw(s, 'inside.north', j)))));
      // One does not stand on another's back: together they would be higher than rock bears.
      if (shields.every(v => Math.acos(Math.min(1, dot(v.at, mid))) > 0.8 * (v.radius + radius))) shields.push({ at: mid, height: (3000 + 12500 * tall) * light, radius }); }
  }
  const first = swells[0], torn = first && draw(s, 'inside.torn') < 0.65, big = 0.45 + 0.55 * draw(s, 'inside.rift'), begins = 0.2 + 0.25 * draw(s, 'inside.begins'), ends = begins + 0.35 + 0.8 * big * draw(s, 'inside.long');
  return { swells, shields, low, rift: torn ? rifted(first.at, 2.4 * (draw(s, 'inside.way') - 0.5), { deep: 6800 * big * light, wide: 0.028 * big, begins, closes: ends - Math.min(0.42, 0.6 * (ends - begins)), ends }, draw(s, 'inside.side') < 0.5 ? -1 : 1) : null };
}
