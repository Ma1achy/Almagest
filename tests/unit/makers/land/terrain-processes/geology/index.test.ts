/** The worlds of cloud/planet-geology in the engine's pages, against what the old program itself met along rays of its pictures (cells kept few, so that it stays quick). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { GEO, GEOLOGY, geoHeights, geoSheet, type Geology } from '../../../../../../src/makers/land/terrain-processes/geology';
import { CELLS, STORE } from '../../../../../../src/core/math/cube';
import { makePage } from '../../../../../../src/kinds/land/planet/land/page/index';
import { world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';

const old = JSON.parse(readFileSync(new URL('../../../../../fixtures/land-makers/geology.json', import.meta.url), 'utf8')) as { id: string; world: Geology; n: number; at: Vector3; halves: number[]; cells: number; steps: number; rays: { d: Vector3; fp: number; z: number; g: number; warm: number; melt: number; slope: number }[] }[];
const unit = (v: Vector3): Vector3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }, cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

it.each(old)('$world, $id: height and colour where the old rays met it', v => {
  const w = { geology: v.world, cells: v.n, ...v.halves.length ? { site: { at: v.at, halves: v.halves, cells: v.cells, steps: v.steps } } : {} }, R = GEOLOGY[v.world].radiusM;
  const off: number[] = [], shade: number[] = [];
  let melt = 0;
  for (const q of v.rays) {
    const z = geoHeights(w, q.d, q.fp)[0]!; off.push(Math.abs(z - q.z) / q.fp);
    const e = unit(cross([0, 0, 1], q.d)), n = cross(q.d, e), dirs: number[] = [];
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) dirs.push(...unit(q.d.map((x, k) => x + (i * e[k]! + j * n[k]!) * 0.75 * q.fp / R) as Vector3));
    const s = geoSheet(w, dirs, 3, 3, q.fp), o = 4 * GEO.all;
    shade.push(Math.abs(s[o + GEO.sent + 1]! - q.g)); melt = Math.max(melt, Math.abs(s[o + GEO.melt]! - q.melt)); expect(Math.abs(s[o + GEO.warm]! - q.warm)).toBeLessThan(v.world === 'ember' ? 60 : 0.6);
  }
  off.sort((a, b) => a - b); shade.sort((a, b) => a - b); const at = (a: number[], p: number) => a[Math.floor(p * (a.length - 1))]!;
  console.log(v.id, v.rays.length, 'rays; height off, pixels: middle', at(off, .5).toFixed(3), 'nine of ten', at(off, .9).toFixed(3), 'worst', at(off, 1).toFixed(2), '; green off: middle', at(shade, .5).toFixed(4), 'nine of ten', at(shade, .9).toFixed(4), 'melt', melt.toFixed(3));
  expect(at(off, .5)).toBeLessThan(0.5); expect(at(off, .9)).toBeLessThan(1.5); expect(at(shade, .5)).toBeLessThan(0.01); expect(at(shade, .9)).toBeLessThan(0.05);
}, 200000);

it('meets the next page, on the plain and by the place', () => {
  const v = old[0]!, made = { geology: v.world, cells: v.n, site: { at: v.at, halves: v.halves, cells: v.cells, steps: v.steps } }, w = world({ seed: 21, gravity: 9.81, oldestGyr: 4, made }, GEOLOGY.terra.radiusM);
  // The place's own page, some 40 m a texel, on the engine's turned axes.
  const d: Vector3 = [v.at[0], -v.at[1], v.at[2]], face = 1, u = d[1] / -d[0], q = d[2] / -d[0];
  for (const level of [4, 9, 13]) {
    const i = Math.min(Math.floor((u + 1) / 2 * 2 ** level), 2 ** level - 2), j = Math.floor((q + 1) / 2 * 2 ** level), t = performance.now(), a = makePage(w, face, level, i, j), ms = performance.now() - t, b = makePage(w, face, level, i + 1, j);
    let h = 0, c = 0; for (let y = 0; y <= CELLS; y++) { const p = (y + 1) * STORE + 65, r = (y + 1) * STORE + 1; h = Math.max(h, Math.abs(a.midM + a.height[2 * p]! - b.midM - b.height[2 * r]!)); c = Math.max(c, Math.abs(a.share[4 * p + 1]! - b.share[4 * r + 1]!)); }
    console.log('level', level, 'page', ms.toFixed(0), 'ms; step to the next', h.toExponential(1), 'm, colour', c, 'of 255; from', a.lowM.toFixed(0), 'to', a.highM.toFixed(0), 'm');
    expect(h).toBeLessThan(0.01); expect(c).toBeLessThanOrEqual(1);
  }
}, 200000);

it('keeps nothing of one place when it goes to another on the same planet', () => {
  const place = (at: Vector3) => ({ geology: 'anvil' as const, cells: 64, site: { at, halves: [90000, 20000], cells: 128, steps: 6 } }), A = unit([0.6, 0.3, 0.2]), B = unit([0.6, 0.31, 0.2]), dirs = Array.from({ length: 200 }, (_, i) => unit([A[0] + 1e-3 * Math.sin(i), A[1] + 1e-3 * Math.cos(1.7 * i), A[2] + 1e-3 * Math.sin(2.3 * i)])).flat();
  const first = geoHeights(place(A), dirs, 200), between = geoHeights(place(B), dirs, 200), again = geoHeights(place(A), dirs, 200), bare = geoHeights({ geology: 'anvil', cells: 64 }, dirs, 200), last = geoHeights(place(A), dirs, 200);
  expect(again).toEqual(first); expect(last).toEqual(first); expect(between).not.toEqual(first); expect(bare).not.toEqual(first);
}, 200000);
