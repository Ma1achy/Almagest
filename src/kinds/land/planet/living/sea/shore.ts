import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { type Planet, wet } from '../../../../../makers/land/planet-sites/living/record';
import { large, broad } from '../../../../../makers/land/planet-sites/living/globe';

const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: Vector3): Vector3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const add = (a: Vector3, b: Vector3, t = 1): Vector3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t], cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], RAD = Math.PI / 180;
export const LOW_SUN = [10, 25] as const;
const strewn = (n: number): Vector3[] => Array.from({ length: n }, (_, i) => { const z = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - z * z), a = 2.399963229728653 * i; return [r * Math.cos(a), r * Math.sin(a), z]; });
const shores = new WeakMap<Planet, number>();
export function roughly(p: Planet): (d: Vector3) => number {
  let s = shores.get(p); if (s === undefined) { const all = p.outlines ? [] : strewn(600).map(d => large(p, d).land).sort((a, b) => a - b); shores.set(p, s = p.outlines ? 0 : p.water >= 1 ? Infinity : all[Math.floor(Math.max(p.water, 0) * all.length)]!); }
  const shore = s; return d => shore === Infinity ? -1000 : broad(large(p, d), shore, p);
}
export interface Shore { near: Vector3; sun: Vector3; radiusM: number; planet?: Planet; height?: (d: Vector3) => number }
export function ashore(o: Shore): Vector3 | null {
  const sea = !!o.planet && wet(o.planet), rough = sea ? roughly(o.planet!) : () => 1, height = o.height ?? rough, near = unit(o.near), sun = unit(o.sun), a = unit(cross(sun, Math.abs(sun[2]) < .9 ? [0, 0, 1] : [1, 0, 0])), b = cross(sun, a);
  const nearest = (all: Vector3[]) => all.map(d => ({ d, k: dot(d, near) })).sort((x, y) => y.k - x.k).map(x => x.d), land = (d: Vector3) => !sea || rough(d) > 0 && height(d) > 3;

  const low = nearest([17.5, 13, 22].flatMap(h => Array.from({ length: 90 }, (_, i) => { const t = (i + .5) * 4 * RAD, c = Math.cos(h * RAD); return add(add(sun.map(x => x * Math.sin(h * RAD)) as Vector3, a, c * Math.cos(t)), b, c * Math.sin(t)); }))).filter(land);
  const round = (d: Vector3) => { const e = unit(cross(Math.abs(d[2]) < .99 ? [0, 0, 1] : [1, 0, 0], d)), n = cross(d, e), k = 3000 / o.radiusM; return [[k, 0], [-k, 0], [0, k], [0, -k]].map(([x, y]) => unit(add(add(d, e, x), n, y!))); };

  const easy = low.find(d => { const h = height(d); return (!sea || h < 2500) && round(d).every(q => { const g = height(q); return (!sea || g > 5) && Math.abs(g - h) < 360; }); }); if (easy || low[0]) return easy ?? low[0]!;
  const all = nearest(strewn(3000)); return all.find(d => dot(d, sun) > Math.sin(5 * RAD) && land(d)) ?? all.find(land) ?? null;
}
