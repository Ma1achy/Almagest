/** The makers in the engine beside their own programs: what those said of their scenes (built from the branches, 25 December 2026) and what the core has. */
import { expect, it } from 'vitest';
import { TRIANGLE, placesOf, runsOf, shapesOf, trianglesOf } from '../../../src/made/core';
import { PICTURES } from '../../../src/made/scenes';
import OLD from './made.json';

// Shapes, places, triangles, triangles seen: what each old program prints first (tips of 25 December 2026, run natively). In the browser's core the last digits of a sine are others: up to a dozen
// triangles of eleven million in the pair of drums. Eight in every run, all with MADE_ALL=1.
const QUICK = ['coast', 'beyond-1', 'entry', 'dock', 'sail', 'station', 'wing', 'water'], all = Object.entries(OLD as unknown as Record<string, [number, number, number, number]>);
it('has every picture of the makers', () => { expect(all.map(([n]) => n).sort()).toEqual(PICTURES.filter(p => !p[1].startsWith('finds ') && p[0] !== 'station-sun').map(p => p[0]).sort()); });
it.each(process.env.MADE_ALL ? all : all.filter(([n]) => QUICK.includes(n)))('grows %s as its maker did', (name, [shapes, places, own, seen]) => {
  const line = PICTURES.find(p => p[0] === name)![1], s = shapesOf(line), p = placesOf(line); expect([s.length, p.length]).toEqual([shapes, places]);
  expect(Math.abs(s.reduce((a, x) => a + x.triangles, 0) - own)).toBeLessThanOrEqual(12); expect(Math.abs(p.reduce((a, x) => a + s[x.shape]!.triangles, 0) - seen)).toBeLessThanOrEqual(12);
}, 300_000);
it('keeps the light of a shape when it is seen from afar', () => {
  const line = PICTURES.find(p => p[0] === 'coast')![1], area = (w: Uint32Array) => { const f = new Float32Array(w.buffer); let a = 0; for (let o = 0; o < w.length; o += TRIANGLE) { const e = (i: number) => [0, 1, 2].map(k => f[o + 3 * i + k]! - f[o + k]!), [x, y] = [e(1), e(2)]; a += Math.hypot(x[1]! * y[2]! - x[2]! * y[1]!, x[2]! * y[0]! - x[0]! * y[2]!, x[0]! * y[1]! - x[1]! * y[0]!) / 2; } return a; };
  for (const r of runsOf(line, 40000)) { const span = Math.hypot(...[0, 1, 2].map(i => r.high[i]! - r.low[i]!)), whole = trianglesOf(line, r, 0), far = trianglesOf(line, r, span / 160); expect(far.length).toBeLessThan(whole.length); expect(area(far) / area(whole)).toBeGreaterThan(0.75); expect(area(far) / area(whole)).toBeLessThan(1.15); }
}, 60_000);
