import type { WeatherSample } from '../../weather/sky/column';
import { MILD, type State } from './index';
import { seenOn, type Lying } from './lying';

// source: cloud/planet-effects state.rs State, its amounts read from the weather and the ground of the hour; life, lava and rockfall are events and stay nothing here.
export function stateAt(sample: WeatherSample, lying: Lying, slope = 0): State {
  const { sky } = sample, lain = seenOn(lying, slope);
  const high = sky.sheets.filter(s => s.iceShare >= 0.5).reduce((most, s) => Math.max(most, s.cover), 0);
  return {
    ...MILD,
    t: sample.surfaceTemperatureK - 273.15,
    rh: sky.fog.intensity > 0 ? 1 + 0.0012 * sky.fog.intensity : sample.relativeHumidity,
    wind: sample.wind.speed10mMS,
    excess: Math.max(0, sample.groundTemperatureK - sample.surfaceTemperatureK),
    dust: Math.min(1, Math.max(sky.dust.devils, sky.dust.opticalDepth)),
    snow: lain.snowCover,
    snowAge: lying.snowAgeH,
    haze: MILD.haze + 0.1 * Math.min(2, sky.dust.opticalDepth),
    cirrus: 0.1 * high,
    nightCloud: sky.upper.noctilucentStrength,
  };
}
