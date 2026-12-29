/** The makers in the engine beside their own programs: what those said of their scenes (built from the branches, 25 December 2026) and what the core has. */
import { expect, it } from 'vitest';
import { TRIANGLE, placesOf, runsOf, shapesOf, trianglesOf } from '../../../src/made/core';
import { PICTURES } from '../../../src/made/scenes';

// Name, shapes, places, triangles, triangles seen: the first line each old program prints.
it.each([['coast', 1, 1, 127068, 127068], ['beyond-1', 1, 1, 167872, 167872], ['entry', 1, 1, 4212, 4212], ['dock', 2, 2, 86784, 86784], ['sail', 2, 2, 88738, 88738], ['station', 1, 1, 249452, 249452], ['wing', 3, 3, 119088, 119088], ['water', 2, 2, 156770, 156770]] as const)('grows %s as its maker did', (name, shapes, places, own, seen) => {
  const line = PICTURES.find(p => p[0] === name)![1], s = shapesOf(line), p = placesOf(line);
  expect([s.length, p.length, s.reduce((a, x) => a + x.triangles, 0), p.reduce((a, x) => a + s[x.shape]!.triangles, 0)]).toEqual([shapes, places, own, seen]);
}, 60_000);
it('keeps the light of a shape when it is seen from afar', () => {
  const line = PICTURES.find(p => p[0] === 'coast')![1], area = (w: Uint32Array) => { const f = new Float32Array(w.buffer); let a = 0; for (let o = 0; o < w.length; o += TRIANGLE) { const e = (i: number) => [0, 1, 2].map(k => f[o + 3 * i + k]! - f[o + k]!), [x, y] = [e(1), e(2)]; a += Math.hypot(x[1]! * y[2]! - x[2]! * y[1]!, x[2]! * y[0]! - x[0]! * y[2]!, x[0]! * y[1]! - x[1]! * y[0]!) / 2; } return a; };
  for (const r of runsOf(line, 40000)) { const span = Math.hypot(...[0, 1, 2].map(i => r.high[i]! - r.low[i]!)), whole = trianglesOf(line, r, 0), far = trianglesOf(line, r, span / 160); expect(far.length).toBeLessThan(whole.length); expect(area(far) / area(whole)).toBeGreaterThan(0.75); expect(area(far) / area(whole)).toBeLessThan(1.15); }
}, 60_000);
// Its figures are grown on nets, where the last digits of a sine count: the same core as a program of the machine has the old 144676, here it is four fewer.
it('grows the small station with its crew', () => { const s = shapesOf(PICTURES.find(p => p[0] === 'small-station')![1]); expect(s.length).toBe(7); expect(Math.abs(s.reduce((a, x) => a + x.triangles, 0) / 144676 - 1)).toBeLessThan(1e-4); }, 120_000);
