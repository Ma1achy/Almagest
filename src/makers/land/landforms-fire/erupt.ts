// Clouds that run along the ground: pyroclastic flows as crowds of puffs over the way water would take. The puff cloud itself is makers/land/planet-lava/scene-ash.ts.
import { fbm, rnd } from '../planet-lava/fast.ts';
import type { Puff } from '../planet-lava/scene-ash.ts';
import { type Patch, hAt } from './page.ts';
/** The way down from a point: the average slope over `w` m, with some memory of the last direction, as a heavy fast current keeps. */
export function descend(p: Patch, x: number, y: number, len: number, w: number, step = 40): [number, number][] {
  const o: [number, number][] = [[x, y]]; let dx = x, dy = y, l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; for (let s = 0; s < len; s += step) { let gx = 0, gy = 0, best = 1e9; for (let k = 0; k < 16; k++) { const a = k * 0.3927, h = hAt(p, x + w * Math.cos(a), y + w * Math.sin(a)); if (h < best) { best = h; gx = Math.cos(a); gy = Math.sin(a); } } dx = 0.75 * dx + 0.25 * gx; dy = 0.75 * dy + 0.25 * gy; l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; x += dx * step; y += dy * step; if (Math.max(Math.abs(x), Math.abs(y)) > p.size * 0.47) break; o.push([x, y]); } return o;
}
/** Puffs of a pyroclastic flow whose front has run `front` m: low and dense at the head, lofting in billows behind it (height about 0.2 of the distance behind the front, up to `loft`). */
export function current(p: Patch, way: [number, number][], front: number, loft: number, seed: number, n: number, ext: number): Puff[] {
  const o: Puff[] = [], step = 40; for (let i = 0; i < n; i++) { const t = rnd(i, 1, seed) ** 0.75, s = front * t, k = Math.min(way.length - 1, Math.floor(s / step)), [x, y] = way[k]!, behind = front - s, up = Math.min(loft, 60 + 0.24 * behind) * rnd(i, 2, seed) ** 1.35, wd = 90 + 0.10 * s + 0.22 * up, a = rnd(i, 3, seed) * 6.283, d = wd * Math.sqrt(rnd(i, 4, seed)), X = x + d * Math.cos(a), Y = y + d * Math.sin(a), r = 60 + 0.05 * s + 0.20 * up + 40 * rnd(i, 5, seed); o.push({ x: X, y: Y, z: hAt(p, X, Y) + up * (1 + 0.3 * fbm(x, y, seed, 900, 2, 0.5, 50)) + 0.25 * r, r, k: ext * (0.45 + 0.55 * Math.exp(-up / 500)), s: i, roll: behind / 12 }); } return o;
}
