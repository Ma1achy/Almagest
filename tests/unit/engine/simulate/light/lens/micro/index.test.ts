// source: tools/measure/lens/truth/truth_micro.py, microlensing and galaxy map
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { kiloparsecM, lightSpeedMS, solarGravityM3S2 } from '../../../../../../../src/core/physics/constants';
import { brighter, einstein, evenDisc, excess, limbDisc, MAS } from '../../../../../../../src/engine/simulate/light/lens/micro/single';
import { criticalCurve, imagesOf, pointLight, starLightCurve, twoLenses, type Complex } from '../../../../../../../src/engine/simulate/light/lens/micro/multi';
import { crossStars, lightMap } from '../../../../../../../src/engine/simulate/light/lens/micro/map';

const old = JSON.parse(readFileSync(new URL('./index.json', import.meta.url), 'utf8')) as {
  u: number[];
  amp: number[];
  excess: number[];
  einstein: number[];
  disc: number[][];
  two: { path: Complex[]; amp: number[]; count: number[]; caustic: number[][]; star: number[] };
  three: { z: Complex[]; e: number[]; amp: number[]; count: number[] };
  map: { half: number; n: number; cell: number; K: number; margin: number; radius: number; x: number[]; y: number[]; m: number[]; light: number[] } };
const near = (a: number, b: number, share: number) => expect(Math.abs(a / b - 1)).toBeLessThan(share);
it('derives the local Einstein angle from the nominal solar GM and SI distances', () => {
  const expectedRad = Math.sqrt(solarGravityM3S2 / (lightSpeedMS * lightSpeedMS * kiloparsecM));
  near(einstein(1, 2, 4).mas * MAS, expectedRad, 1e-13);
});
it(
  'one lens',
  () => {
    old.u.forEach((u, i) => { near(brighter(u), old.amp[i]!, 1e-12); near(excess(u), old.excess[i]!, 1e-12); });
    const t = einstein(.3, 6, 8);
    near(t.mas, old.einstein[0]!, 1e-9);
    near(t.au, old.einstein[1]!, 1e-9);
  }
);
it(
  'a star with a size, even and darker at its edge',
  () => { for (const [u, r, a, b] of old.disc as [number, number, number, number][]) { near(evenDisc(u, r), a, 1e-9); near(limbDisc(u, r, .55), b, 1e-9); } }
);
it('two and three lenses: light, images, caustics', () => {
  const { z, e } = twoLenses(1, .5);
  pointLight(old.two.path, z, e).forEach((a, i) => near(a, old.two.amp[i]!, 1e-8));
  pointLight(old.two.path, old.three.z, old.three.e).forEach((a, i) => near(a, old.three.amp[i]!, 1e-8));
  old.two.path.forEach((p, i) => { expect(imagesOf(p, z, e).length).toBe(old.two.count[i]);
  expect(imagesOf(p, old.three.z, old.three.e).length).toBe(old.three.count[i]); });
  const now = criticalCurve(z, e, 90).caus;
  for (const [x, y] of old.two.caustic as [number, number][]) expect(Math.min(...now.map(c => Math.hypot(c[0] - x, c[1] - y)))).toBeLessThan(1e-6);
});
it(
  'the light curve of a star that crosses a caustic',
  () => {
    const { z, e } = twoLenses(1, .5), pick = [5, 14, 17, 20, 23, 26, 35];
    starLightCurve(pick.map(i => old.two.path[i]!), .03, .55, z, e).forEach((a, i) => near(a, old.two.star[pick[i]!]!, 1e-6));
  }
);
it('the map behind the stars of a galaxy, pixel by pixel', () => {
  const m = old.map,
    got = lightMap({ kappa: .394, gamma: .395, half: m.half, n: m.n, cell: m.cell, K: m.K, margin: m.margin, radius: m.radius, stars: { x: m.x, y: m.y, m: m.m } });
  let off = 0, all = 0;
  m.light.forEach((v, i) => { all += v; off += Math.abs(got[i]! - v); });
  expect(off / all).toBeLessThan(1e-3);
  let k = 1;
  const r = crossStars(() => (k = k * 16807 % 2147483647) / 2147483647);
  expect(Array.from(r.stars.m).reduce((a, b) => a + b, 0) / r.radius ** 2).toBeCloseTo(.394, 1);
});
