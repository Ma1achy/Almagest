import { casesInPart } from '../../cases';
import { expect, it } from 'vitest';
import { TRIANGLE, placesOf, runsOf, shapesOf, trianglesOf } from '../../../../../src/makers/built/made/core';
import { PICTURES } from '../../../../../src/kinds/built/models/presets';
import OLD from './records/made.json';

// source: native makers, 25 December 2026. Sines differ by up to twelve triangles in eleven million in the drums.
// source: counted again on 1 January 2027 for the eleven pictures with the Shuttle, Saturn V or the lander, whose bodies were drawn anew after the real craft
const quick = ['coast', 'beyond-1', 'entry', 'dock', 'sail', 'station', 'wing', 'water'];
const pictures = OLD as Record<string, number[]>;

export function pictureCatalogue(): void {
  it('has every picture of the makers', () => { expect(Object.keys(pictures).sort()).toEqual(PICTURES.filter(p => !/^(finds|little|green) /.test(p[1]) && p[0] !== 'station-sun' && !p[0].startsWith('mars-spin')).map(p => p[0]).sort()); });
  it('keeps the light of a shape when it is seen from afar', () => {
    const line = PICTURES.find(p => p[0] === 'coast')![1], area = (w: Uint32Array) => { const f = new Float32Array(w.buffer); let a = 0; for (let o = 0; o < w.length; o += TRIANGLE) { const e = (i: number) => [0, 1, 2].map(k => f[o + 3 * i + k]! - f[o + k]!), [x, y] = [e(1), e(2)]; a += Math.hypot(x[1]! * y[2]! - x[2]! * y[1]!, x[2]! * y[0]! - x[0]! * y[2]!, x[0]! * y[1]! - x[1]! * y[0]!) / 2; } return a; };
    for (const r of runsOf(line, 40000)) { const span = Math.hypot(...[0, 1, 2].map(i => r.high[i]! - r.low[i]!)), whole = trianglesOf(line, r, 0), far = trianglesOf(line, r, span / 160); expect(far.length).toBeLessThan(whole.length); expect(area(far) / area(whole)).toBeGreaterThan(0.75); expect(area(far) / area(whole)).toBeLessThan(1.15); }
  });
  it('grows the small station with its crew', () => { const n = shapesOf(PICTURES.find(p => p[0] === 'small-station')![1]).map(x => x.triangles); expect([...n.slice(0, 5), n[6]]).toEqual([14788, 15432, 15116, 14432, 1536, 64]); expect(n).toHaveLength(7); });
}

export function checkPictures(url: string): void {
  const files = import.meta.glob('./parts/pictures/**/*.test.ts');
  for (const name of casesInPart(Object.keys(pictures), files, url)) {
    it.runIf(process.env.MADE_ALL || quick.includes(name))(`grows ${name} as its maker did`, () => {
      const [shapes, places, own, seen] = pictures[name]!;
      const line = PICTURES.find(p => p[0] === name)![1];
      const made = shapesOf(line), placed = placesOf(line);
      expect([made.length, placed.length]).toEqual([shapes, places]);
      expect(Math.abs(made.reduce((a, x) => a + x.triangles, 0) - own!)).toBeLessThanOrEqual(12);
      expect(Math.abs(placed.reduce((a, x) => a + made[x.shape]!.triangles, 0) - seen!)).toBeLessThanOrEqual(12);
    });
  }
}

// source: engineers' program ccf862f2e, run natively.
const ENGINEERS: Record<string, [number, number]> = { 'crew-line-up': [4438698, 4438698], 'crew-window': [2883348, 2883348], 'crew-flag': [2069606, 2069606], 'crew-tree': [1144368, 5822568], 'crew-table': [2086826, 2086826], 'crew-outside': [775108, 775108], 'crew-faces': [4328382, 4328382], 'crew-kin': [10818546, 10818546], 'crew-dials': [5168680, 5168680] };

export function checkEngineers(url: string): void {
  const files = import.meta.glob('./parts/engineers/*.test.ts');
  for (const name of casesInPart(Object.keys(ENGINEERS), files, url)) {
    it.runIf(process.env.MADE_ALL || name === 'crew-outside')(`grows ${name} as the engineers' own program did`, () => {
      const line = PICTURES.find(p => p[0] === name)![1], shapes = shapesOf(line);
      const own = shapes.reduce((a, x) => a + x.triangles, 0);
      const seen = placesOf(line).reduce((a, x) => a + shapes[x.shape]!.triangles, 0);
      expect(Math.abs(own / ENGINEERS[name]![0] - 1)).toBeLessThan(1e-3);
      expect(Math.abs(seen / ENGINEERS[name]![1] - 1)).toBeLessThan(1e-3);
    }, 900_000);
  }
}
