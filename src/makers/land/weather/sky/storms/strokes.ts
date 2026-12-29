import type { Vector3 } from '../../../../../core/math/vec';
import { succeeded, type Result } from '../../../../../core/result';
import { steps, type Moment } from '../../../../../universe/time/clock';
import type { WeatherError } from '../../faults';
import type { WeatherWorld } from '../../records';
import type { WeatherSample } from '../column';
import { FLASH_DURATION_S, flashesInInterval, flashLightAt, type LightningFlash } from './lightning';

interface StormReading {
  readonly wind: Pick<WeatherSample['wind'], 'eastMS' | 'northMS'>;
  readonly sky: { storm: Pick<WeatherSample['sky']['storm'], 'baseM' | 'topM' | 'intensity' | 'flashRatePerKm2H'> };
}

export interface ActiveStroke extends LightningFlash {
  readonly relativeLight: number;
}

export function activeStrokes(world: WeatherWorld, direction: Vector3, moment: Moment, radiusM: number,
  weather: (at: Moment) => Result<StormReading, WeatherError>): Result<ActiveStroke[], WeatherError> {
  const flashes = flashesInInterval(world, direction, moment - steps(FLASH_DURATION_S), moment + 1n, radiusM, at => {
    const air = weather(at);
    if (!air.ok) return air;
    const { wind, sky: { storm } } = air.value;
    return { stormIntensity: storm.intensity, flashRatePerKm2H: storm.flashRatePerKm2H,
      stormBaseM: storm.baseM, stormTopM: storm.topM, steerEastMS: wind.eastMS, steerNorthMS: wind.northMS };
  });
  if (!flashes.ok) return flashes;
  return succeeded(flashes.value.map(flash => ({ ...flash, relativeLight: flashLightAt(flash, moment) })));
}
