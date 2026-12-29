/**
 * Where a visitor comes down who names no place: on land, near what they look at, with the sun low enough for long shadows. The chooser (arrive.ts) then finds the spot and the view within a few km of it.
 * Asked in the page itself, between two frames: COUNTS at most some 3300 rough heights of a world with a sea, 10 to 20 us each, and few true ones.
 */
import { broad, large } from '../../kinds/planet/living/globe';
import { wet, type Planet } from '../../kinds/planet/living/record';
import type { V3 } from '../../core/sunlight';

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const add = (a: V3, b: V3, t = 1): V3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], RAD = Math.PI / 180;
/** Of the sun over the horizon, degrees. OURS, for long shadows. */
export const LOW_SUN = [10, 25] as const;
/** Evenly over the ball. */
const strewn = (n: number): V3[] => Array.from({ length: n }, (_, i) => { const z = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - z * z), a = 2.399963229728653 * i; return [r * Math.cos(a), r * Math.sin(a), z]; });

const shores = new WeakMap<Planet, number>();
/** Height of the large forms of a world with a sea, m, before its map is there: the shore lies where the wanted share of a few hundred places is below it, as globe.ts has it with all of its nodes. */
export function roughly(p: Planet): (d: V3) => number {
  let s = shores.get(p); if (s === undefined) { const all = p.outlines ? [] : strewn(600).map(d => large(p, d).land).sort((a, b) => a - b); shores.set(p, s = p.outlines ? 0 : p.water >= 1 ? Infinity : all[Math.floor(Math.max(p.water, 0) * all.length)]!); }
  const shore = s; return d => shore === Infinity ? -1000 : broad(large(p, d), shore, p);
}
export interface Shore { /** what one looks at, or is over: a way from the middle, on the axes of the ground as all here */ near: V3; sun: V3; radiusM: number; planet?: Planet; /** m over the level of the sea, or of the ball; left out: not known yet */ height?: (d: V3) => number }
/** The nearest good place; null: there is no land. */
export function ashore(o: Shore): V3 | null {
  const sea = !!o.planet && wet(o.planet), rough = sea ? roughly(o.planet!) : () => 1, height = o.height ?? rough, near = unit(o.near), sun = unit(o.sun), a = unit(cross(sun, Math.abs(sun[2]) < .9 ? [0, 0, 1] : [1, 0, 0])), b = cross(sun, a);
  const nearest = (all: V3[]) => all.map(d => ({ d, k: dot(d, near) })).sort((x, y) => y.k - x.k).map(x => x.d), land = (d: V3) => !sea || rough(d) > 0 && height(d) > 3;
  // Rings about the way to the sun: on each it stands equally high.
  const low = nearest([17.5, 13, 22].flatMap(h => Array.from({ length: 90 }, (_, i) => { const t = (i + .5) * 4 * RAD, c = Math.cos(h * RAD); return add(add(sun.map(x => x * Math.sin(h * RAD)) as V3, a, c * Math.cos(t)), b, c * Math.sin(t)); }))).filter(land);
  const round = (d: V3) => { const e = unit(cross(Math.abs(d[2]) < .99 ? [0, 0, 1] : [1, 0, 0], d)), n = cross(d, e), k = 3000 / o.radiusM; return [[k, 0], [-k, 0], [0, k], [0, -k]].map(([x, y]) => unit(add(add(d, e, x), n, y!))); };
  // First where it goes on for as far as the chooser looks and no mountain side begins; then any land in such light; then any by day; then any.
  const easy = low.find(d => { const h = height(d); return (!sea || h < 2500) && round(d).every(q => { const g = height(q); return (!sea || g > 5) && Math.abs(g - h) < 360; }); }); if (easy || low[0]) return easy ?? low[0]!;
  const all = nearest(strewn(3000)); return all.find(d => dot(d, sun) > Math.sin(5 * RAD) && land(d)) ?? all.find(land) ?? null;
}
