/** The home coast of cloud/one-world-2 (src/land-makers/one-world): its beaches and rock as the old tests had them, and one shore for every page that asks. */
import { expect, it } from 'vitest';
import { Coasts, SHORE, shore, shorePaints } from '../../src/land-makers/one-world/shore.ts';
import { EAST, NORTH, SITE, flat, isHome } from '../../src/land-makers/one-world/ground.ts';
import { LAND_VIEWS, landScene } from '../../src/photometric/body/land/views';
import { isEarth, oldWorld, onOld } from '../../src/photometric/body/land/made';
import { valleyFog } from '../../src/land-makers/one-world/valley-fog';
import { byShore, optics, waterOf } from '../../src/photometric/body/living/water';

const UM = [0.61, 0.55, 0.465], paint = shorePaints(SHORE, UM);
/** One level of 6 m whose land is `f` of the way east and north. */
const run = (f: (x: number, y: number) => number) => { const T = 6, c = new Coasts((_f, _l, x0, y0, nx, ny) => Float64Array.from({ length: nx * ny }, (_, o) => f((x0 + o % nx) * T, (y0 + Math.floor(o / nx)) * T)), () => T); return (i: number, j = 0) => { const g = { h: f(i * T, j * T), rough: 0, wood: 0 }, a = new Float64Array(3).fill(0.1), sandy = shore(SHORE, paint, c.at(0, 0, i, j, { sd: 0, mean: 0, land: 0 }), i * T, j * T, T, 0, g, a); return { h: g.h, sandy, a }; }; };
it('gives a flat shore a beach, and shallows that deepen seaward', () => {
  const at = run(x => x < 0 ? Math.min(-x * 0.02, 4) + 0.1 : -30);
  expect(at(5).h).toBeGreaterThan(-1.8); expect(at(5).h).toBeLessThan(0); expect(at(50).h).toBeGreaterThan(-15);
  let last = 0; for (const i of [27, 40, 50]) { expect(-at(i).h).toBeGreaterThan(last); last = -at(i).h; }
  expect(at(-2).h).toBeGreaterThan(0); expect(at(5).sandy).toBeGreaterThan(0.78); expect(at(-2).a[0]).toBeGreaterThan(0.18);
});
it('leaves a steep shore of rock, whose floor drops faster', () => { const at = run(x => x < 0 ? Math.min(-x * 0.9, 300) + 1 : -30); expect(at(8).sandy).toBeLessThan(0.24); expect(at(8).h).toBeLessThan(-2.5); expect(at(-6).h).toBeGreaterThan(20); });
it('measures a shore from level to level without a step, on every tile alike', () => {
  const texel = (l: number) => 256 / 2 ** l, line = (y: number) => 40 * Math.sin(y / 170), f = (x: number, y: number) => (line(y) - x) * 0.05, make = () => new Coasts((_f, l, x0, y0, nx, ny) => Float64Array.from({ length: nx * ny }, (_, o) => f((x0 + o % nx) * texel(l), (y0 + Math.floor(o / nx)) * texel(l))), texel), a = make(), b = make(), c = { sd: 0, mean: 0, land: 0 };
  for (let l = 1; l < 7; l++) { const T = texel(l); let before = NaN; for (let i = -200; i < 200; i++) { const one = a.at(0, l, i, 7, c).sd, two = b.at(0, l, 2 * Math.floor(i / 2) + (i & 1), 7, { sd: 0, mean: 0, land: 0 }).sd; expect(two).toBe(one); const reach = 52 * 256, is = Math.max(-reach, Math.min(reach, i * T - line(7 * T))); expect(Math.abs(one - is)).toBeLessThan(30 + 0.12 * Math.abs(is) + 1.5 * T); if (i > -200) expect(Math.abs(one - before)).toBeLessThan(2.6 * T); before = one; } }
});
it('stands the old cameras of the home world over its coast', () => {
  const R = 6.371e6, homes = LAND_VIEWS.filter(v => isHome(v.made)); expect(homes.map(v => v.id)).toEqual(['world-coast', 'world-high', 'world-orbit', 'world-valley', 'world-night', 'world-young', 'world-storm']);
  for (const id of ['world-coast', 'world-young', 'world-storm']) { const v = homes.find(h => h.id === id)!, l = Math.hypot(...v.eye), [x, y] = flat(v.eye.map(q => q / l) as never, R); expect(x).toBeCloseTo(8800, 0); expect(y).toBeCloseTo(-24600, 0); }
  expect(EAST[0] * SITE[0] + EAST[1] * SITE[1]).toBeCloseTo(0, 12); expect(NORTH[2]).toBeGreaterThan(0); expect(onOld([1, 2, 3])).toEqual([1, -2, 3]);
  expect(isEarth('home')).toBe(true); expect(oldWorld('home').seed).toBe(21); expect(oldWorld('home-young').star.T).toBe(5640);
});
it('keeps the iron of the young sea in what takes its light, to the shore', () => {
  const p = landScene(LAND_VIEWS.find(v => v.id === 'world-young')!).spheres[1]!.planet!, w = waterOf(p), none = { ...w, iron: 0 };
  expect(p.hazeKind).toBe('organic'); expect(optics(w, 0.465).takes - optics(none, 0.465).takes).toBeCloseTo(0.42 * (Math.exp(-0.63) + 0.02), 6); expect(byShore(w, 3, 0).iron).toBe(0.42);
});
it('fills the valley behind the coast with fog to a level under its ranges, and none far off', () => {
  const R = 6.371e6, v = LAND_VIEWS.find(x => x.id === 'world-valley')!, l = Math.hypot(...v.eye), eye = onOld(v.eye.map(q => q / l) as never), p = landScene(v).spheres[1]!.planet!; expect(p.pool).toBe('home-valley');
  // From the eye along the look, 6 km on: the old picture has its fog there, well under the eye.
  const ahead = onOld(v.eye.map((q, i) => q + 6000 * v.fwd[i]!) as never), a = Math.hypot(...ahead), f = valleyFog(ahead.map(q => q / a) as never, R);
  expect(f.thick).toBeGreaterThan(10); expect(f.thick).toBeLessThan(26.1); expect(1e3 * f.top).toBeLessThan(l - R - 300); expect(f.top).toBeGreaterThan(f.base);
  expect(valleyFog(eye, R).thick).toBeGreaterThan(0); expect(valleyFog([0, 0, 1], R).thick).toBe(0);
  for (const id of ['world-coast', 'world-high']) expect(landScene(LAND_VIEWS.find(x => x.id === id)!).spheres[1]!.planet!.pool).toBeUndefined();
});
