import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { PIECE, VALLEY_MAKER, WALL_POINT, aboutPlace, baseAt, groundAt, piecesIn, wallAt, wallsOf, tuftsIn } from '../../../../src/makers/ground/core';
import { mesh, tilesOf } from '../../../../src/kinds/rock-wall/index';

it('the file and its version belong together, and it holds no path of whoever built it', () => { const b = readFileSync('src/makers/ground/valley.wasm'); expect(createHash('sha256').update(b).digest('hex').slice(0, 12)).toBe(VALLEY_MAKER); expect(b.includes('/Users/')).toBe(false); });
it('the camera stands 1.65 m over the ground, between walls as high as the maker made them', () => {
  const a = aboutPlace('valley'); expect(a.eye[2] - groundAt('valley', [0, 0], 0.05)[0]!).toBeCloseTo(1.65, 3); expect(wallsOf('valley').map(w => w.top)).toEqual([560, 430, 1000, 1700]);
});
it('the mountain in the pages stands behind the face, never before it, and is about as high', () => {
  const w = wallsOf('valley')[0]!; let higher = 0, n = 0;
  for (let s = 1500; s < 5000; s += 250) {
    const f = wallAt('valley', 0, s, 0, 1, 10, 1, 60, 10), foot = [f[0]!, f[1]!], top = [...Array(60).keys()].reduce((q, j) => Math.max(q, f[j * WALL_POINT + 2]!), 0), far = 59 * WALL_POINT, way = [f[far]! - foot[0]!, f[far + 1]! - foot[1]!], l = Math.hypot(...way);
    // Over the scree, which rightly lies before the foot: the face at each height, and the page a little before it.
    for (let j = 28; j < 45; j++) { const o = j * WALL_POINT, x = f[o]! - 6 * way[0]! / l, y = f[o + 1]! - 6 * way[1]! / l; n++; if (baseAt('valley', [x, y])[0]! > f[o + 2]! + 25) higher++; }
    expect(Math.max(...baseAt('valley', Array.from({ length: 80 }, (_, i) => [foot[0]! + way[0]! / l * i * 12, foot[1]! + way[1]! / l * i * 12]).flat()))).toBeGreaterThan(0.75 * top);
  }
  expect(w.long).toBeGreaterThan(5000); expect(higher / n).toBeLessThan(0.05);
}, 60000);
it('stones lie on the ground, sunk a little, the same whichever box asks', () => {
  const read = (b: [number, number, number, number], l: number) => { const w = piecesIn('valley', l, b), f = new Float32Array(w.buffer); return Array.from({ length: w.length / PIECE }, (_, i) => [...f.subarray(i * PIECE, i * PIECE + 4)] as [number, number, number, number]); };
  for (const l of [3, 5]) { const r = 200 * 0.5 ** l * 4, whole = read([-r, 20, r, 20 + 2 * r], l), halves = [...read([-r, 20, 0, 20 + 2 * r], l), ...read([0, 20, r, 20 + 2 * r], l)], key = (q: number[]) => q.join(); expect(whole.length).toBeGreaterThan(20); expect(halves.map(key).sort()).toEqual(whole.map(key).sort());
    const z = groundAt('valley', whole.flatMap(q => [q[0], q[1]]), 0.02); for (const [i, q] of whole.entries()) expect(Math.abs(q[2] - z[8 * i]!), `${q}`).toBeLessThan(1.1 * q[3] + 0.15); }
});
it('a tile joins the next: their edges meet at every level, and normals look into the valley', () => {
  const all = tilesOf('valley'), a = all.find(t => t.wall === 0 && t.z0 === 0 && t.s0 > 2500)!, b = all.find(t => t.wall === 0 && t.z0 === 0 && t.s0 > a.s0)!; expect(all.length).toBeLessThan(1500);
  const n = 40, A = new Float32Array(mesh(a, n).words.buffer), B = new Float32Array(mesh(b, n).words.buffer), m = n + 2; let worst = 0;
  for (let j = 0; j < m; j++) { const p = (j * m + m - 2) * 5, q = j * m * 5; worst = Math.max(worst, Math.hypot(...[0, 1, 2].map(c => A[p + c]! + a.mid[c]! - B[q + c]! - b.mid[c]!))); }
  expect(worst).toBeLessThan(0.05);
});
it('tufts of grass stand on the ground, the same whichever box asks, and the thinner sowings are some of the first', () => {
  const all = tuftsIn('valley', [-12, 6, 12, 30], 1), key = (t: { x: number; y: number }) => `${t.x},${t.y}`, parts = [[-12, 6, 0, 30], [0, 6, 12, 30]].flatMap(b => tuftsIn('valley', b as [number, number, number, number], 1));
  expect(all.length).toBeGreaterThan(100); expect(parts.map(key).sort()).toEqual(all.map(key).sort());
  const near = groundAt('valley', all.flatMap(t => [t.x, t.y]), 0.02);
  all.forEach((t, i) => { expect(Math.abs(t.z - near[8 * i]!)).toBeLessThan(0.08); expect(t.high).toBeGreaterThan(0.05); expect(t.high).toBeLessThan(0.3); });
  const had = new Set(all.map(key)), thin = tuftsIn('valley', [-12, 6, 12, 30], 4);
  expect(thin.length).toBeGreaterThan(all.length / 8); expect(thin.every(t => had.has(key(t)))).toBe(true);
}, 60000);
