/**
 * Random fast ways through a planet, a moon, a wood and a town: does any pass a solid? `node paths.mjs [ways a world] [seed]`
 * The check is separate from the sweep: points along the free part of each way are looked at against every triangle's height and every shape near.
 */
import { hash4 } from '../../src/photometric/body/land/noise';
import { world } from '../../src/photometric/body/land/relief';
import { landRelief } from './land';
import { gap } from '../../src/engine/solid/shapes';
import { Space, type Body } from '../../src/engine/solid/space';
import { add, along, len, mul, sub, unit, type V3 } from '../../src/engine/solid/vec';
import { compass, forest, moon, planet, village } from './worlds';

export function chances(seed: number) { let n = 0; return () => hash4(n++, seed, 17, 91) / 4294967296; }
const way = (r: () => number): V3 => { const z = 2 * r() - 1, q = Math.sqrt(1 - z * z); let x = 2 * r() - 1, y = 2 * r() - 1; const l = Math.sqrt(x * x + y * y) || 1; x /= l; y /= l; return [q * x, q * y, z]; };

export interface Tally { ways: number; touched: number; free: number; short: number; through: number; early: number; msEach: number; most: number; what: Record<string, number> }
export function run(name: string, space: Space, N: number, seed: number, mid?: V3, spread = 40): Tally {
  const r = chances(seed), R = space.contents.relief.radiusM, t: Tally = { ways: N, touched: 0, free: 0, short: 0, through: 0, early: 0, msEach: 0, most: 0, what: {} };
  let ms = 0;
  for (let n = 0; n < N; n++) {
    // From a height of 1 m to 100 radii, at or past the world, 1 m to a light year long.
    const d = mid ? unit(add(mul(mid, R), add(mul(compass(mid)[0], (r() - 0.5) * 2 * spread), mul(compass(mid)[1], (r() - 0.5) * 2 * spread)))) : way(r), k = r(), h = space.ground.height(d);
    const alt = mid && k < 0.8 ? h + 1 + 40 * r() * r() : h + 1 + Math.exp(Math.log(1.5) + r() * Math.log(100 * R)), body: Body = { r: 0.05 + 0.3 * r(), tall: r() < 0.5 ? 0 : 1.2, up: d };
    let p = mul(d, R + alt);
    if (k > 0.6 && !mid) p = mul(way(r), len(p));
    const aim = mid ? mul(unit(add(mul(mid, R), mul(way(r), spread))), R + h + 12 * r()) : mul(way(r), R * (0.9 + 0.12 * r())), u = r() < 0.7 ? unit(sub(aim, p)) : way(r), L = Math.exp(r() * Math.log(9.4607e15)), up = unit(p);
    const b = { ...body, up };
    if (!space.fits(p, b)) continue;
    const t0 = performance.now(), hit = space.sweep(p, mul(u, L), b), dt = performance.now() - t0;
    ms += dt; t.most = Math.max(t.most, dt);
    const end = hit ? len(sub(hit.at, p)) : L;
    if (hit) { t.what[hit.what] = (t.what[hit.what] ?? 0) + 1; if (hit.what === 'too long a way') t.short++; else { t.touched++; const g = space.nearest(hit.at, b, 1); if (!g || g.gap > 0.01) t.early++; } } else t.free++;
    // The part of the way near the world, and points on it: a third of them in the last metres.
    const m = -(p[0] * u[0] + p[1] * u[1] + p[2] * u[2]), near = Math.max(0, m - 1.01 * R), far = Math.min(end, m + 1.01 * R), low = Math.min(Math.max(m, 0), end);
    let inside = len(along(p, u, low)) < R + space.contents.relief.least;
    for (let q = 0; q < 24 && !inside && far > near; q++) {
      const s = q % 3 ? near + (far - near) * r() : Math.max(end - 30 * r() * r(), 0); if (s > end) continue;
      inside = solid(space, along(p, u, s));
    }
    if (inside) t.through++;
  }
  t.msEach = ms / N;
  console.log(name.padEnd(8), JSON.stringify(t), JSON.stringify(space.count), 'blocks', space.ground.made, 'tops', space.tops);
  return t;
}
/** Is this point in the ground or in a shape? Asks for all shapes about it, and measures nothing along a way. */
export function solid(space: Space, p: V3): boolean {
  const l = len(p), h = l - space.contents.relief.radiusM;
  if (h > space.contents.relief.most + 60) return false;
  if (h < space.ground.height(mul(p, 1 / l)) - 1e-6) return true;
  for (const g of space.contents.groups ?? []) if (len(sub(p, g.c)) < g.r) for (const s of g.shapes) if (gap(s, p) < -1e-6) return true;
  let hit = false; if (space.contents.strewn) space.nearest(p, { r: 1e-6, tall: 0, up: mul(p, 1 / l) }, 0.001, g => { if (g < -1e-5) hit = true; });
  return hit;
}
const mid = unit([0.4, 0.55, 0.5]);
/** The live renderer's own dry world. */
export const live = (seed = 4) => ({ relief: landRelief(world({ seed, gravity: 3.71, oldestGyr: 3.85 }, 3.3895e6)) });
export const WORLDS: [string, () => Space, V3?, number?][] = [['planet', () => new Space(planet())], ['moon', () => new Space(moon())], ['wood', () => new Space(forest()), mid, 120], ['live', () => new Space(live())], ['town', () => new Space(village(9, mid)), mid, 80]];
if (typeof process !== 'undefined' && process.argv[1]?.endsWith('paths.mjs')) {
  const N = Number(process.argv[2] ?? 1000), seed = Number(process.argv[3] ?? 1), only = process.argv[4];
  for (const [name, make, at, spread] of WORLDS) if (!only || only === name) run(name, make(), N, seed, at, spread);
}
