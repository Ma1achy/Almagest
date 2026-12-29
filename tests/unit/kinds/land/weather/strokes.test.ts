import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { flashesInInterval, flashLightAt } from '../../../../../src/makers/land/weather/sky/storms/lightning';
import { activeStrokes } from '../../../../../src/makers/land/weather/sky/storms/strokes';
import { steps } from '../../../../../src/universe/time/clock';
import { lonLatDir } from '../../../session/world-fields/weather/dir';
import { valueOf } from '../../../names/value';
import { EARTH } from './worlds';

it('reads the original flash envelope on its first tick and propagates missing weather', () => {
  const direction = lonLatDir(262, 37);
  const start = steps(175 * 86400 + 18 * 3600);
  const context = { stormIntensity: 0.75, flashRatePerKm2H: 8, stormBaseM: 1400, stormTopM: 13000, steerEastMS: 12, steerNorthMS: 3 };
  const first = valueOf(flashesInInterval(EARTH, direction, start, start + steps(120), 50000, () => context))[0]!;
  const weather = () => succeeded({ wind: { eastMS: 12, northMS: 3 },
    sky: { storm: { intensity: 0.75, flashRatePerKm2H: 8, baseM: 1400, topM: 13000 } } });
  const read = (at: bigint) => valueOf(activeStrokes(EARTH, direction, at, 50000, weather)).find(s => s.key === first.key);
  expect(read(first.moment - 1n)).toBeUndefined();
  expect(read(first.moment)).toEqual({ ...first, relativeLight: flashLightAt(first, first.moment) });
  expect(read(first.moment + steps(2))).toBeUndefined();
  const fault = failed({ kind: 'climate-not-in-yet' } as const);
  expect(activeStrokes(EARTH, direction, first.moment, 50000, () => fault)).toEqual(fault);
});
