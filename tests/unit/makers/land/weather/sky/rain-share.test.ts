import { expect, it } from 'vitest';
import { annualMeanMmH } from '../../../../../../src/makers/land/weather/sky/precip';
import rain from '../../../../../../src/makers/land/weather/sky/rain-share.ts?raw';
import { nameRain, rainShareAt, rainSteps, takeRain } from '../../../../../../src/makers/land/weather/sky/rain-share';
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

it('reads the rain of a world from the table that was told of it, which is the one it would make, and from no other', () => {
  const climate = { sampleAt: ([, , z]: readonly number[]) => ({ precipitationMYr: 1 + z! }) } as unknown as ClimateMean;
  const worldOf = () => ({ surfacePressurePa: 1e5, sky: { yearS: 86400 * 300, spinS: 86400, locked: true } }) as WeatherWorld;
  let asked = 0;
  const weather = ((_: WeatherWorld, __: ClimateMean, dir: readonly number[]) => { asked++; return { ok: true, value: { sky: { precipitation: { groundRateMmH: 1e-4 * (2 + dir[2]!) } } } }; }) as unknown as Parameters<typeof rainShareAt>[3];
  const latitudes = [-.95, -.31, .02, .5, .99], own = worldOf(), read = (world: WeatherWorld) => latitudes.map(at => rainShareAt(world, climate, at, weather));
  const made = rainSteps(own, climate, weather);
  let step = made.next();
  while (!step.done) step = made.next();
  const alone = read(worldOf());
  if (!step.value.ok) return expect.fail(step.value.error.kind);
  takeRain({ of: 'a wet world', bands: step.value.value });
  const told = worldOf(), other = worldOf();
  nameRain(told.sky, 'a wet world'); nameRain(other.sky, 'another');
  asked = 0;
  expect(read(told)).toEqual(alone);
  expect(asked).toBe(0);
  expect(read(other)).toEqual(alone);
  expect(asked).toBeGreaterThan(0);
});
