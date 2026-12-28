/** Spicules against the study's own (cloud/stars-look-3, threads.py): the same eye at the edge of the same Sun, six populations of each. The study's means and spreads were taken from its code. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';
import { curtain, fibrils, spicules, type Curves } from '../../../../../../src/kinds/cosmos/star/corona/curves';
import { Chance } from '../../../../../../src/universe/systems/chance';
const eye = [-0.868724115, 0.160836528, 0.605057041] as Vector3, ahead = [-0.192843164, 0.247104624, -0.949605612] as Vector3, right = [0.300485159, 0.936147873, 0.182581018] as Vector3, half = 0.0900315185;
const star = { mm: 690.142639, spic: 0.987891018, seed: 3, super: 0.042719081, hours: 33900.4375 };
const middle = (v: number[], at = .5) => [...v].sort((a, b) => a - b)[Math.floor(at * (v.length - 1))]!, mean = (v: number[]) => v.reduce((a, x) => a + x, 0) / v.length;
const made = (n: number) => { const r = new Chance(100 + n, 7); let i = 0; return spicules(star, { eye, ahead, right, half }, { u: () => r.u(1, i++), n: () => r.n(2, i++) }); };
it('grows the study\'s kind of jets: as many, as high, as wide, leaning as much', () => {
  const all = [0, 1, 2, 3, 4, 5].map(made).map(({ points, data }) => {
    const n = data.length / 6 / points, at = (j: number, k: number) => [...data.subarray(6 * (j * points + k), 6 * (j * points + k) + 3)] as Vector3, high: number[] = [], wide: number[] = [], lean: number[] = [];
    for (let j = 0; j < n; j++) { const a = at(j, 0), b = at(j, points - 1), w = b.map((x, i) => x - a[i]!), l = Math.hypot(...w); high.push((Math.hypot(...b) - 1) * star.mm); wide.push(data[6 * j * points + 3]! * star.mm * 1e3); lean.push(Math.acos(Math.min(1, w.reduce((s, x, i) => s + x * a[i]!, 0) / Math.max(l, 1e-12))) * 180 / Math.PI); }
    expect(data.every(Number.isFinite)).toBe(true); return [n, middle(high), middle(high, .95), middle(wide), middle(lean)];
  });
  // Study: jets, height in Mm at the middle and at 95 %, half width in km, lean in degrees; within three times its own spread, or 5 %.
  ([[4296, 200], [3.225, .026], [7.563, .12], [123.4, .62], [16.52, .78]] as const).forEach(([want, spread], k) => expect(Math.abs(mean(all.map(a => a[k]!)) - want), `number ${k}`).toBeLessThan(Math.max(3 * spread, .05 * want)));
}, 30000);
it('stands the same for the same chance, and its feet are on the star', () => { const a = made(0); expect(made(0).data).toEqual(a.data); for (let j = 0; j < a.data.length; j += 6 * a.points) expect(Math.abs(Math.hypot(a.data[j]!, a.data[j + 1]!, a.data[j + 2]!) - 1)).toBeLessThan(1e-5); });
const chance = (a: number, b: number) => { const r = new Chance(a, b); let i = 0; return { u: () => r.u(1, i++), n: () => r.n(2, i++) }; };
const place = (v: Curves, j: number, k: number) => [...v.data.subarray(6 * (j * v.points + k), 6 * (j * v.points + k) + 3)] as Vector3;
it('roots as many fibrils as the study, as long and as wide', () => {
  // The study at the prominence picture's own eye, four populations: 34190 +- 310 fibrils, 5.97 Mm long, 170 km half width, light .0739.
  const a = JSON.parse(readFileSync(new URL('../fibrils.json', import.meta.url), 'utf8')) as { mm: number; spic: number; seed: number; super: number; hours: number; net: number; m: Vector3; rss: number; poles: number[][]; eye: Vector3; ahead: Vector3; right: Vector3; up: Vector3; wide: number; high: number };
  const v = fibrils({ ...a, field: { m: a.m, rss: a.rss, poles: a.poles.map(p => ({ at: p.slice(0, 3) as Vector3, q: p[3]! })) } }, { ...a, half: 0 }, chance(500, 11)), n = v.data.length / 6 / v.points, long: number[] = [], wide: number[] = []; let gas = 0, light = 0;
  for (let j = 0; j < n; j += 7) { let l = 0; for (let k = 1; k < v.points; k++) { const p = place(v, j, k - 1); l += Math.hypot(...place(v, j, k).map((x, i) => x - p[i]!)); } long.push(l * a.mm); wide.push(v.data[6 * j * v.points + 3]! * a.mm * 1e3); }
  for (let i = 0; i < v.data.length; i += 6) { gas += v.data[i + 4]! * v.data[i + 3]!; light += v.data[i + 5]! * v.data[i + 3]!; }
  expect(v.data.every(Number.isFinite)).toBe(true); expect(Math.abs(n / 34190 - 1)).toBeLessThan(.06); expect(Math.abs(middle(long) / 5.969 - 1)).toBeLessThan(.03); expect(Math.abs(middle(wide) / 170.3 - 1)).toBeLessThan(.02); expect(Math.abs(light / gas / .0739 - 1)).toBeLessThan(.02);
}, 60000);
it('hangs a curtain on the star, no higher than its crest may be, with threads as wide as the study has them', () => {
  const v = curtain(star, { mid: [1, 0, 0], along: [0, 1, 0], length: 150, height: 52, threads: 520 }, chance(300, 9)), n = v.data.length / 6 / v.points, wide: number[] = []; let low = 9, top = 0;
  for (let j = 0; j < n; j++) { wide.push(v.data[6 * j * v.points + 3]! * star.mm * 1e3); for (let k = 0; k < v.points; k++) { const z = (Math.hypot(...place(v, j, k)) - 1) * star.mm; low = Math.min(low, z); if (v.data[6 * (j * v.points + k) + 4]! > 0) top = Math.max(top, z); } }
  expect(n).toBe(522); expect(v.data.every(Number.isFinite)).toBe(true); expect(low).toBeGreaterThan(-.1); expect(top).toBeLessThan(52 * 1.12 * 1.1); expect(top).toBeGreaterThan(20); expect(Math.abs(middle(wide) / 200 - 1)).toBeLessThan(.12);
}, 60000);
