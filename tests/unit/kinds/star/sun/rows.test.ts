/** The rows of a magnetic star against those the study's own `Look` filled for four stars (data-sun-rows.json, cloud/stars-look-3). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { rand, type Draw } from '../../../../../src/makers/field/star/sun-groups';
import { sunAt, SOURCE, type SunLaws } from '../../../../../src/makers/field/star/sun-rows';
type Known = Record<'mass' | 'seed' | 'teff' | 'logg' | 'lum' | 'radius' | 'hours' | 'period' | 'rss' | 'quiet' | 't0' | 'poles' | 'pairs' | 'flux', number> & Omit<SunLaws, 'teff' | 'period'> & { m: number[] };
const known = JSON.parse(readFileSync(new URL('./expected.json', import.meta.url), 'utf8')) as Known[];
const chance = (uid: number): Draw => { let k = 0; return { u: () => rand(uid, 1, k++), n: () => Math.sqrt(-2 * Math.log(Math.max(rand(uid, 2, k++), 1e-9))) * Math.cos(2 * Math.PI * rand(uid, 3, k)) }; };
it.each(known.map(k => [k.mass, k] as const))('fills the row of a star of %d Suns as the study does', (_, k) => {
  const now = sunAt(k, k.hours / 24, chance), near = (a: number, b: number, share: number, what: string) => expect(Math.abs(a / b - 1), what).toBeLessThan(share);
  for (const f of ['rossby', 'cover', 'cycle', 'dipole', 'gran', 'granRms', 'granLife', 'super', 'tu', 'tp', 'mm', 'bpeak', 'qnet'] as const) near(now.laws[f], k[f], 2e-6, f);
  expect(now.laws.convective).toBe(k.convective); expect(SOURCE).toBe(k.rss);
  // Its field was kept in single precision; the quiet surface before its last weighing, and after it.
  now.m.forEach((x, i) => expect(Math.abs(x - k.m[i]!)).toBeLessThan(2e-6 * Math.hypot(...k.m))); expect(Math.abs(now.t0 - k.quiet)).toBeLessThan(.02); expect(Math.abs(now.t0 - k.t0)).toBeLessThan(1);
  // The groups are drawn from another source of chance; their flux is the pairs' and the same.
  expect(now.pairs).toHaveLength(k.pairs); expect(now.poles).toHaveLength(k.poles); near(now.poles.reduce((a, p) => a + Math.abs(p.q), 0), k.flux, 1e-3, 'flux');
});
