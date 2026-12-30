import type { Gases } from '../../universe/systems/air/sea';
import { failed, succeeded } from '../../core/result';
import type { Answer, Spot } from '../../universe/address/faces';
import type { Waters } from '../../makers/land/waters/gives';
import type { Weather } from '../../makers/land/weather/gives';
import { gasMedium, waterMedium, type LayeredMedium } from './medium';
import { gasConstantJMolK } from '../../core/physics/constants';
import { saturationVapourPressurePa } from '../../core/physics/matter/vapour';
import type { WeatherSample } from '../../makers/land/weather/sky/column';

// source: the mixing ratio w = (R_air / R_vapour) e / (p - e), solved for the air's own gas constant.
function molarKgOfAir({ vapour, mixingRatioKgKg, relativeHumidity, temperatureK, pressurePa }: WeatherSample): number | undefined {
  const vapourPa = relativeHumidity * saturationVapourPressurePa(vapour, temperatureK);
  if (!(mixingRatioKgKg > 0 && vapourPa > 0 && vapourPa < pressurePa)) return undefined;
  return gasConstantJMolK / (mixingRatioKgKg * (pressurePa - vapourPa) / vapourPa * vapour.gasConstantJKgK);
}

export function localMedium(waters: Answer<Waters>, weather: Answer<Weather>, spot: Spot, atmosphere?: Answer<Gases>): Answer<LayeredMedium | null> {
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
  // source: the weather column starts at the reference surface; the air a little under it is taken as the air on it.
  const air = weather.value.at({ ...spot, heightM: Math.max(0, spot.heightM) });
  if (!air.ok) return air;
  const state = air.value;
  if (state.pressurePa === 0) return succeeded(null);
  if (atmosphere && !atmosphere.ok) return atmosphere;
  const gases = atmosphere?.value;
  const molarKg = 'molarMassKg' in state && typeof state.molarMassKg === 'number' ? state.molarMassKg : molarKgOfAir(state);
  if (!(molarKg !== undefined && molarKg > 0)) return failed({ kind: 'part-not-in-yet', what: 'molar mass of the local air' });
  return succeeded(gasMedium({ up: spot.direction, pressurePa: state.pressurePa, temperatureK: state.temperatureK,
    molarKg, gases, humidity: state.relativeHumidity, windMps: state.wind.velocityMS }));
}
