import { expect, it } from 'vitest';
import { STANDS, formOf, leaves, timber } from '../../../src/kinds/tree/form';
import { library } from '../../../src/kinds/fern/frond';
import { SPECIES, suits } from '../../../src/flora/species';
import type { Made } from '../../../src/engine/kind';

const keys = STANDS.map((_, stand) => ({ species: 'oak', stand, g: 10 }) as const);
/** Area of what one bunch draws, m2, twigs left out. Reads the words as flora.wgsl does. */
function area(m: Made, bunch: number): number {
  const w = m.words, f = new Float32Array(w.buffer), [most, each, lists, corners, puts] = w as unknown as [number, number, number, number, number]; let sum = 0;
  for (let i = 0; i < each; i++) { const last = w[puts + (bunch * each + i) * 6 + 5]!, size = (last & 0xffff) / 65535 * 4, form = last >>> 16 & 255; if (!size) continue;
    for (let t = 0; t < most; t += 3) { const at = [0, 1, 2].map(k => corners + w[lists + form * most + t + k]! * 5); if ((w[at[0]! + 4]! & 255) > 127) continue; const p = at.map(o => [f[o]!, f[o + 1]!, f[o + 2]!]), u = p[1]!.map((x, k) => x - p[0]![k]!), v = p[2]!.map((x, k) => x - p[0]![k]!); sum += size * size * Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; } }
  return sum;
}
it('forms are trees of a sensible size, in bunches that lie close together, and fit the pool', () => {
  for (const key of keys) {
    const f = formOf(key); expect(f.K.H).toBeGreaterThan(10); expect(f.K.H).toBeLessThan(30); const r = f.bunches.map(b => b.reachM).sort((a, b) => a - b); expect(r[r.length >> 1]).toBeLessThan(3); expect(r[r.length - 1]).toBeLessThan(6); expect(f.puts.filter(Boolean).length).toBe(f.K.at.length);
    let bytes = 0; for (let l = 1; l <= 5; l++) for (const m of [timber(key, l), leaves(key, l)]) { bytes += m.index.byteLength + m.words.byteLength; expect(m.index.length).toBeLessThan(2e6); } expect(bytes).toBeLessThan(14 * 2 ** 20);
  }
}, 60000);
it('a bunch keeps its leaf area from level to level', () => {
  const made = [1, 2, 3, 4, 5].map(l => leaves(keys[1]!, l)), sums = made.map(m => { let a = 0; for (let b = 0; b < 40; b++) a += area(m, b); return a; }); console.log('leaf area of 40 bunches, m2, far to near:', sums.map(x => x.toFixed(0)).join(' '));
  for (const x of sums) { expect(x / sums[4]!).toBeGreaterThan(.6); expect(x / sums[4]!).toBeLessThan(1.4); }
}, 60000);
it('an oak likes a mild wet year, and neither desert nor frost', () => {
  const year = (C: number, mm: number) => Array.from({ length: 12 }, () => ({ kelvin: C + 273.15, rainMm: mm })), n = SPECIES.oak.niche; expect(suits(n, year(10, 2))).toBeGreaterThan(.8); expect(suits(n, year(25, .3))).toBeLessThan(.01); expect(suits(n, year(-10, 2))).toBe(0); expect(suits(n, year(-60, 0))).toBe(0);
});
it('ferns fit a submission each and the pool together', () => { const m = [library(2), library(1), library(0)]; console.log('fern corners:', m.map(x => x.index.length).join(' '), 'MB:', m.map(x => ((x.index.byteLength + x.words.byteLength) / 2 ** 20).toFixed(2)).join(' ')); for (const x of m) expect(x.index.length).toBeLessThan(5e5); expect(m.reduce((a, x) => a + x.index.byteLength + x.words.byteLength, 0)).toBeLessThan(14 * 2 ** 20); });
