import { failed, succeeded } from '../core/result';
import type { Answer, PlaceAsked, Spot, Take } from '../universe/address/faces';
import type { WeatherSample } from '../makers/land/weather/sky/column';
import type { AtmosphereConditions, LightBand } from '../engine/render/camera/capture/input';
import { clampRange as clamp } from '../engine/render/camera/capture/input';
import { depths, extinction, usualSeeing } from './sky/air';

export type SkyConditionKind = 'clear' | 'hazy' | 'partly-cloudy' | 'overcast' | 'precipitating';

export interface ObservingWeather {
  readonly altitudeM: number;
  readonly pressurePa: number;
  readonly ambientC: number;
  readonly windSpeedMS: number;
  readonly windGustMS: number;
  readonly seeingArcsec: number;
  readonly windShakeArcsec: number;
  readonly cloudCover: number;
  readonly cloudOpticalDepth: number;
  readonly cloudTransmission: number;
  readonly dustOpticalDepth: number;
  readonly precipitationKind: string;
  readonly precipitationRateMmH: number;
  readonly solarElevationDeg: number;
  readonly quality: SkyConditionKind;
  readonly observable: boolean;
  readonly reasons: readonly string[];
}

export function observingWeatherFromSample(sample: WeatherSample): ObservingWeather {
  const altitudeM = Math.max(0, sample.altitudeM);
  const ambientC = sample.temperatureK - 273.15;
  const windSpeedMS = Math.max(0, sample.wind.speed10mMS);
  const gustDeltaMS = Math.hypot(sample.wind.gustMS[0], sample.wind.gustMS[1], sample.wind.gustMS[2]);
  const windGustMS = Math.max(windSpeedMS, sample.wind.speedMS + gustDeltaMS);
  const baseSeeing = usualSeeing(altitudeM);
  const windTurbulence = 0.045 * Math.max(0, windSpeedMS - 4) + 0.03 * Math.max(0, windGustMS - windSpeedMS);
  const convectiveTurbulence = 0.0008 * Math.min(2000, Math.max(0, sample.lift.capeJKg));
  const seeingArcsec = clamp(baseSeeing + windTurbulence + convectiveTurbulence, 0.35, 12);

  const windShakeArcsec = windSpeedMS > 8 ? 0.12 * (windSpeedMS - 8) : 0;
  const cloudCover = clamp(sample.sky.cloudCoverTotal, 0, 1);
  const precipRate = Math.max(0, sample.sky.precipitation.groundRateMmH);
  const precipKind = sample.sky.precipitation.kind;
  let sheetOpticalDepth = 0;
  for (const sheet of sample.sky.sheets) {
    const thickKm = Math.max(0, sheet.topM - sheet.baseM) / 1000;
    sheetOpticalDepth += Math.max(0, sheet.extinctionPerKm) * thickKm * clamp(sheet.cover, 0, 1);
  }
  const fogOpticalDepth = sample.sky.fog.intensity > 0
    ? Math.max(0, sample.sky.fog.extinctionPerKm) * (Math.max(0, sample.sky.fog.depthM) / 1000)
    : 0;
  const cloudOpticalDepth = precipKind !== 'none' && precipRate > 0
    ? Math.max(sheetOpticalDepth, 4.0 + 0.8 * precipRate) + fogOpticalDepth
    : Math.max(sheetOpticalDepth, 2.6 * cloudCover * cloudCover) + fogOpticalDepth;
  const cloudTransmission = Math.exp(-cloudOpticalDepth);
  const dustOpticalDepth = Math.max(0, sample.sky.dust.opticalDepth);

  let quality: SkyConditionKind = 'clear';
  if (precipKind !== 'none' && precipRate > 0) quality = 'precipitating';
  else if (cloudCover >= 0.7) quality = 'overcast';
  else if (cloudCover >= 0.3) quality = 'partly-cloudy';
  else if (dustOpticalDepth >= 0.25) quality = 'hazy';

  const observable = quality !== 'overcast' && quality !== 'precipitating';
  const reasons = [
    ...sample.reasons,
    `Zenith seeing ${seeingArcsec.toFixed(2)} arcsec`,
    `Cloud transmission ${(cloudTransmission * 100).toFixed(0)}%`,
  ];

  return {
    altitudeM,
    pressurePa: sample.pressurePa,
    ambientC,
    windSpeedMS,
    windGustMS,
    seeingArcsec,
    windShakeArcsec,
    cloudCover,
    cloudOpticalDepth,
    cloudTransmission,
    dustOpticalDepth,
    precipitationKind: precipKind,
    precipitationRateMmH: precipRate,
    solarElevationDeg: sample.solarElevationDeg,
    quality,
    observable,
    reasons,
  };
}

export function atmosphereFromWeather(
  weather: ObservingWeather,
  bands: readonly LightBand[],
  airMassValue = 1,
  skyRadianceByBand?: readonly number[],
): AtmosphereConditions {
  const air = depths({
    heightM: weather.altitudeM,
    haze: Math.max(0.02, 0.06 + weather.dustOpticalDepth),
    cloud: 0,
  });
  const extinctionMagPerAirMass = bands.map(band => {
    const nm = Math.round(clamp(band.wavelengthUm * 1000, 320, 1100) / 10) * 10;
    return extinction(air, nm);
  });
  return {
    seeingArcsec: weather.seeingArcsec,
    airMass: Math.max(1, airMassValue),
    extinctionMagPerAirMass,
    cloudTransmission: weather.cloudTransmission,
    dustOpticalDepth: weather.dustOpticalDepth,
    skyRadianceByBand,
    ambientC: weather.ambientC,
    windShakeArcsec: weather.windShakeArcsec,
  };
}

export async function weatherAboveTelescope(
  take: Take,
  asked: PlaceAsked,
  spot: Spot,
): Promise<Answer<ObservingWeather>> {
  const face = await take('weather');
  if (!face.ok) return face;
  const atPlace = await face.value.of(asked);
  if (!atPlace.ok) return atPlace;
  const sample = atPlace.value.at(spot);
  if (!sample.ok) return sample;
  if (!Number.isFinite(sample.value.temperatureK) || !(sample.value.pressurePa >= 0)) {
    return failed({ kind: 'outside-law', law: 'weather sample', says: 'Weather above the telescope needs finite temperature and nonnegative pressure.' });
  }
  return succeeded(observingWeatherFromSample(sample.value));
}
