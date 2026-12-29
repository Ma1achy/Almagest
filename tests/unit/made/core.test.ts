/** The makers in the engine beside their own programs: what those said of their scenes (built from the branches, 25 December 2026) and what the core has. */
import { expect, it } from 'vitest';
import { TRIANGLE, placesOf, runsOf, shapesOf, trianglesOf } from '../../../src/made/core';
import { PICTURES } from '../../../src/made/scenes';
import OLD from './made.json';

// Shapes, places, triangles, triangles seen: what each old program prints first (tips of 25 December 2026, run natively). In the browser's core the last digits of a sine are others: up to a dozen
// triangles of eleven million in the pair of drums. Eight in every run, all with MADE_ALL=1.
const QUICK = ['coast', 'beyond-1', 'entry', 'dock', 'sail', 'station', 'wing', 'water'], all = Object.entries(OLD as unknown as Record<string, [number, number, number, number]>);
it('has every picture of the makers', () => { expect(all.map(([n]) => n).sort()).toEqual(PICTURES.filter(p => !/^(finds|little|green) /.test(p[1]) && p[0] !== 'station-sun' && !p[0].startsWith('mars-spin') && !/^craft (mary|blip) /.test(p[1])).map(p => p[0]).sort()); });
it.each(process.env.MADE_ALL ? all : all.filter(([n]) => QUICK.includes(n)))('grows %s as its maker did', (name, [shapes, places, own, seen]) => {
  const line = PICTURES.find(p => p[0] === name)![1], s = shapesOf(line), p = placesOf(line); expect([s.length, p.length]).toEqual([shapes, places]);
  expect(Math.abs(s.reduce((a, x) => a + x.triangles, 0) - own)).toBeLessThanOrEqual(12); expect(Math.abs(p.reduce((a, x) => a + s[x.shape]!.triangles, 0) - seen)).toBeLessThanOrEqual(12);
}, 300_000);
it('keeps the light of a shape when it is seen from afar', () => {
  const line = PICTURES.find(p => p[0] === 'coast')![1], area = (w: Uint32Array) => { const f = new Float32Array(w.buffer); let a = 0; for (let o = 0; o < w.length; o += TRIANGLE) { const e = (i: number) => [0, 1, 2].map(k => f[o + 3 * i + k]! - f[o + k]!), [x, y] = [e(1), e(2)]; a += Math.hypot(x[1]! * y[2]! - x[2]! * y[1]!, x[2]! * y[0]! - x[0]! * y[2]!, x[0]! * y[1]! - x[1]! * y[0]!) / 2; } return a; };
  for (const r of runsOf(line, 40000)) { const span = Math.hypot(...[0, 1, 2].map(i => r.high[i]! - r.low[i]!)), whole = trianglesOf(line, r, 0), far = trianglesOf(line, r, span / 160); expect(far.length).toBeLessThan(whole.length); expect(area(far) / area(whole)).toBeGreaterThan(0.75); expect(area(far) / area(whole)).toBeLessThan(1.15); }
}, 60_000);
// The figure is one of the engineers, who by their maker's word take the place of the little system's first crew; with that crew the old program had 144676. The other six shapes are the station's.
it('grows the small station with its crew', () => { const n = shapesOf(PICTURES.find(p => p[0] === 'small-station')![1]).map(x => x.triangles); expect([...n.slice(0, 5), n[6]]).toEqual([14788, 15432, 15116, 14432, 1536, 64]); expect(n).toHaveLength(7); }, 120_000);
// Triangles, and triangles seen, that the engineers' own program prints (ccf862f2e, run natively). They are grown on nets, where the last digits of a sine count.
const ENGINEERS: Record<string, [number, number]> = { 'crew-line-up': [4438698, 4438698], 'crew-window': [2883348, 2883348], 'crew-flag': [2069606, 2069606], 'crew-tree': [1144368, 5822568], 'crew-table': [2086826, 2086826], 'crew-outside': [775108, 775108], 'crew-faces': [4328382, 4328382], 'crew-kin': [10818546, 10818546], 'crew-dials': [5168680, 5168680] };
it.each(Object.keys(ENGINEERS).filter(n => process.env.MADE_ALL || n === 'crew-outside'))('grows %s as the engineers\' own program did', n => {
  const l = PICTURES.find(p => p[0] === n)![1], s = shapesOf(l), own = s.reduce((a, x) => a + x.triangles, 0), seen = placesOf(l).reduce((a, x) => a + s[x.shape]!.triangles, 0); console.log(n, own, seen, ENGINEERS[n]);
  expect(Math.abs(own / ENGINEERS[n]![0] - 1)).toBeLessThan(1e-3); expect(Math.abs(seen / ENGINEERS[n]![1] - 1)).toBeLessThan(1e-3);
}, 900_000);
