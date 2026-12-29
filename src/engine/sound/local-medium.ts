import { failed, succeeded } from '../../core/result';
import type { Answer, Spot } from '../../universe/address/faces';
import type { Waters } from '../../makers/land/waters/gives';
import type { Weather } from '../../makers/land/weather/gives';
import { gasMedium, waterMedium, type LayeredMedium } from './medium';

export function localMedium(waters: Answer<Waters>, weather: Answer<Weather>, spot: Spot): Answer<LayeredMedium | null> {
  if (!waters.ok) return waters;
  if (spot.heightM === undefined || !Number.isFinite(spot.heightM)) {
    return failed({ kind: 'outside-law', law: 'sound medium', says: 'Give the height above the reference surface in metres.' });
  }
  const here = waters.value.at(spot);
  if (!here.ok) return here;
  const water = here.value;
  if (water.surfacePresent && spot.heightM < water.surfaceLevelM && spot.heightM >= water.bedHeightM) {
    if (water.liquid !== 'water' && water.liquid !== 'brine') {
      return failed({ kind: 'part-not-in-yet', what: `acoustics of ${water.liquid ?? 'this liquid'}` });
    }
    return succeeded(waterMedium({ up: spot.direction, windMps: water.flowVectorBodyMS,
      temperatureK: water.warmthK, saltPerMille: water.saltGKg, depthM: water.surfaceLevelM - spot.heightM }));
  }
  if (!weather.ok) return weather;
  const air = weather.value.at(spot);
  if (!air.ok) return air;
  const state = air.value;
  if (state.pressurePa === 0) return succeeded(null);
  if (!('molarMassKg' in state) || typeof state.molarMassKg !== 'number' || !(state.molarMassKg > 0)) {
    return failed({ kind: 'part-not-in-yet', what: 'molar mass of the local air' });
  }
  return succeeded(gasMedium({ up: spot.direction, pressurePa: state.pressurePa, temperatureK: state.temperatureK,
    molarKg: state.molarMassKg, humidity: state.relativeHumidity, windMps: state.wind.velocityMS }));
}
