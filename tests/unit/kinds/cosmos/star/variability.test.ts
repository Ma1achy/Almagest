import { expect, it } from 'vitest';
import { DAY, SUN_KG, SUN_M, type Body } from '../../../../../src/universe/systems/record';
import { steps } from '../../../../../src/universe/time/clock';
import { PULSATION_RECORDS, stellarVariability } from '../../../../../src/kinds/cosmos/star/variability';

const starBody = (over: Partial<Body>): Pick<Body, 'make' | 'mass' | 'radius' | 'temperature' | 'day' | 'compact' | 'feeds'> => ({
  make: 'star',
  mass: SUN_KG,
  radius: SUN_M,
  temperature: 5772,
  day: 25.4 * DAY,
  ...over,
});

it('drives every physical pulsation class from stellar records without kind switches', () => {
  const cases: readonly { name: string; expected: string; body: Partial<Body>; minDays: number; maxDays: number }[] = [
    { name: 'Classical Cepheid', expected: 'Classical Cepheid', body: { mass: 5 * SUN_KG, radius: 45 * SUN_M, temperature: 5900, day: 60 * DAY }, minDays: 2, maxDays: 40 },
    { name: 'RR Lyrae', expected: 'RR Lyrae', body: { mass: 0.65 * SUN_KG, radius: 5.2 * SUN_M, temperature: 6700, day: 40 * DAY }, minDays: 0.2, maxDays: 1.0 },
    { name: 'Mira AGB', expected: 'Mira variable', body: { mass: 1.5 * SUN_KG, radius: 280 * SUN_M, temperature: 2900, day: 4000 * DAY }, minDays: 100, maxDays: 900 },
    { name: 'Semiregular RGB', expected: 'Semiregular giant', body: { mass: 1.3 * SUN_KG, radius: 45 * SUN_M, temperature: 3600, day: 400 * DAY }, minDays: 25, maxDays: 250 },
    { name: 'Delta Scuti', expected: 'Delta Scuti', body: { mass: 1.8 * SUN_KG, radius: 2.2 * SUN_M, temperature: 7600, day: 1.5 * DAY }, minDays: 0.02, maxDays: 0.3 },
    { name: 'Beta Cephei', expected: 'Beta Cephei', body: { mass: 11 * SUN_KG, radius: 6.5 * SUN_M, temperature: 24000, day: 2 * DAY }, minDays: 0.08, maxDays: 0.35 },
    { name: 'SPB', expected: 'Slowly pulsating B star', body: { mass: 4.5 * SUN_KG, radius: 3.1 * SUN_M, temperature: 14500, day: 2 * DAY }, minDays: 0.5, maxDays: 3.5 },
    { name: 'LBV', expected: 'Luminous blue variable', body: { mass: 55 * SUN_KG, radius: 45 * SUN_M, temperature: 22000, day: 20 * DAY }, minDays: 150, maxDays: 950 },
    {
      name: 'ZZ Ceti white dwarf', expected: 'ZZ Ceti white dwarf',
      body: {
        mass: 0.6 * SUN_KG, radius: 0.0125 * SUN_M, temperature: 11800, day: 1200,
        compact: { kind: 'white dwarf', field: 1e3, lean: 0, leanAt: 0, pole: 11800, belt: 11800, caps: [] },
      },
      minDays: 150 / DAY, maxDays: 1250 / DAY,
    },
    {
      name: 'V777 Her white dwarf', expected: 'V777 Her white dwarf',
      body: {
        mass: 0.6 * SUN_KG, radius: 0.013 * SUN_M, temperature: 25000, day: 1200,
        compact: { kind: 'white dwarf', field: 1e3, lean: 0, leanAt: 0, pole: 25000, belt: 25000, caps: [] },
      },
      minDays: 120 / DAY, maxDays: 1050 / DAY,
    },
    {
      name: 'Active red dwarf', expected: 'UV Ceti / BY Draconis',
      body: { mass: 0.2 * SUN_KG, radius: 0.22 * SUN_M, temperature: 3300, day: 0.8 * DAY },
      minDays: 0.79, maxDays: 0.81,
    },
  ];
  expect(PULSATION_RECORDS.length).toBeGreaterThanOrEqual(13);
  for (const item of cases) {
    const body = starBody(item.body);
    const t0 = stellarVariability(body, 42, 0n);
    expect(t0.variable, item.name).toBe(true);
    expect(t0.classes, item.name).toContain(item.expected);
    expect(t0.periodDays!, item.name).toBeGreaterThanOrEqual(item.minDays);
    expect(t0.periodDays!, item.name).toBeLessThanOrEqual(item.maxDays);
    expect(t0.amplitudeMag, item.name).toBeGreaterThan(0);
    const quarter = stellarVariability(body, 42, steps(t0.periodS! * 0.25));
    const half = stellarVariability(body, 42, steps(t0.periodS! * 0.5));
    const full = stellarVariability(body, 42, steps(t0.periodS!));
    expect(quarter.temperatureScale !== half.temperatureScale || quarter.radiusScale !== half.radiusScale, item.name).toBe(true);
    if (PULSATION_RECORDS.find(r => r.label === item.expected)?.secondaryPeriodRatio === 0) {
      expect(full.radiusScale, item.name).toBeCloseTo(t0.radiusScale, 6);
      expect(full.temperatureScale, item.name).toBeCloseTo(t0.temperatureScale, 6);
    }
  }
});

it('keeps quiet non-pulsating stars steady across time', () => {
  const quietSun = starBody({ mass: SUN_KG, radius: SUN_M, temperature: 5772, day: 25.4 * DAY });
  const reading = stellarVariability(quietSun, 7, steps(1e7));
  expect(reading.variable).toBe(false);
  expect(reading.radiusScale).toBe(1);
  expect(reading.temperatureScale).toBe(1);
  expect(reading.luminosityScale).toBe(1);
});
