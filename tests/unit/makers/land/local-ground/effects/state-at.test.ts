import { expect, it } from 'vitest';
import { inAir, looseOf } from '../../../../../../src/makers/land/local-ground/effects/index';
import { BARE } from '../../../../../../src/makers/land/local-ground/effects/lying';
import { stateAt } from '../../../../../../src/makers/land/local-ground/effects/state-at';
import type { WeatherSample } from '../../../../../../src/makers/land/weather/sky/column';

const blow = {
  surfaceTemperatureK: 261, groundTemperatureK: 261, relativeHumidity: 0.75, wind: { speed10mMS: 14 },
  sky: { sheets: [], fog: { intensity: 0 }, dust: { devils: 0, opticalDepth: 0 }, upper: { noctilucentStrength: 0 } },
} as unknown as WeatherSample;

it('drives the laws of the old pictures from any hour: cold wind over fallen snow drifts', () => {
  const state = stateAt(blow, { ...BARE, snowSweMm: 30, snowAgeH: 12 });
  expect(state.snow).toBe(1);
  expect(inAir({ state }, [0, 0, 1.5], [0, 10, 1.5]).map(b => b.law)).toContain('spindrift');
  expect(looseOf({ state, el: 9 }, [0, 0, 1.5], [0, 10, 1.5], () => 0).map(l => l.sort)).toContain('adrift');
  expect(inAir({ state: stateAt(blow, BARE) }, [0, 0, 1.5], [0, 10, 1.5]).map(b => b.law)).not.toContain('spindrift');
});
