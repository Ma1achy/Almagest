import { expect, it } from 'vitest';
import { infectedHistory } from '../../../../../src/makers/life/star-life/growth/history';
import { SUN_HOST } from './sun-host';

it('tells one infected star over a thousand years, and its wet world growing cold', () => {
  const told = infectedHistory(SUN_HOST, { imagined: 1, peoples: 0 }, 1000, 101);
  if (!told.ok) throw Error(told.error.kind);
  const dates = told.value;
  expect(dates.map(d => d.year)).toEqual(Array.from({ length: 101 }, (_, i) => 10 * i));
  expect(dates[0]!.coverMean).toBeLessThan(1e-6);
  expect(dates[0]!.worlds[0]!.coldByK).toBeLessThan(1e-3);
  expect(new Set(dates.map(d => d.stage))).toContain('bloom');
  const thick = dates.reduce((a, b) => b.coverMean > a.coverMean ? b : a);
  expect(thick.coverMean).toBeGreaterThan(.03);
  expect(thick.lightLostW).toBeCloseTo(SUN_HOST.luminosityW * thick.coverMean, -15);
  expect(thick.worlds.map(w => w.id)).toEqual(['earth-like']);
  expect(thick.worlds[0]!.coldByK).toBeGreaterThan(2);
  for (const d of dates) expect(d.coverMean).toBeGreaterThanOrEqual(0);
  expect(infectedHistory(SUN_HOST, { imagined: 1, peoples: 0 }, 1000, 101)).toEqual(told);
});

it('is off by default', () => {
  expect(infectedHistory(SUN_HOST, { imagined: 0, peoples: 0 }, 1000, 11)).toEqual({ ok: false, error: { kind: 'imagined-life-off' } });
});
