import { expect, it } from 'vitest';
import { annualMeanMmH } from '../../../../../../src/makers/land/weather/sky/precip';
import rain from '../../../../../../src/makers/land/weather/sky/rain-share.ts?raw';
import { rainShareAt } from '../../../../../../src/makers/land/weather/sky/rain-share';
import type { WeatherWorld, ClimateMean } from '../../../../../../src/makers/land/weather/records';

it('reports why storms cannot be sampled instead of storing a unit rain correction', () => {
  const world = { surfacePressurePa: 0, sky: { yearS: 86400, spinS: 3600 } } as WeatherWorld;
  const climate = {} as ClimateMean;
  const sample = () => rainShareAt(world, climate, 0, () => expect.fail('There is no air here.'));
  const fault = { ok: false, error: { kind: 'no-atmosphere', surfacePressurePa: 0 } };
  expect(sample()).toEqual(fault);
  expect(sample()).toEqual(fault);
});

it('uses the same annual to hourly conversion for the climate and the sampled rain', () => {
  expect(annualMeanMmH(8.766)).toBeCloseTo(1, 12);
  expect(rain).toContain('annualMeanMmH(climateSample.precipitationMYr)');
});
