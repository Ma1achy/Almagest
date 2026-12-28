import { broken, unhandled } from '../../../core/result';
import { groundHeight } from '../../../makers/land/planet-sites/land/ground/relief';
import { climateFromGlobe, climateOverDryGround, weatherWorldFromPlanet } from '../../../kinds/land/planet/living/air/weather-climate';
import { skyOf } from '../../../makers/land/terrain-processes/climate';
import { activeStormsAt, weatherAt, type ClimateMean, type StormRecord, type WeatherError, type WeatherSample, type WeatherWorld } from '../../../makers/land/weather';
import { entries, log, share } from '../../../search/field';
import type { FieldSite } from '../../../search/field/site';

interface WeatherSiteCache {
  readonly world: WeatherWorld;
  readonly climate: ClimateMean;
  readonly storms: readonly StormRecord[];
}

const cacheByTime = new WeakMap<object, Map<string, WeatherSiteCache>>();
const lastSampleBySite = new WeakMap<FieldSite, WeatherSample | null>();

function resolveCache(site: FieldSite): WeatherSiteCache | null {
  const planet = site.planet(), body = site.body(), system = site.system(), sky = planet?.sky ?? (body && system && skyOf(system, body));
  if (!planet || !body || !sky) return null;

  const keyObj: object = site.living() ?? body;
  let timeMap = cacheByTime.get(keyObj);
  if (!timeMap) {
    timeMap = new Map();
    cacheByTime.set(keyObj, timeMap);
  }
  const timeKey = `${body.id}:${site.time.toString()}`;
  const hit = timeMap.get(timeKey);
  if (hit) return hit;

  const world = weatherWorldFromPlanet(planet, body.radius, sky), climate = climateUnder(site);
  if (!climate) return null;
  const storms = activeStormsAt(world, climate, site.time);
  if (!storms.ok) return noWeather(storms.error);
  const entry: WeatherSiteCache = { world, climate, storms: storms.value };
  if (timeMap.size > 16) timeMap.delete(timeMap.keys().next().value!);
  timeMap.set(timeKey, entry);
  return entry;
}

function climateUnder(site: FieldSite): ClimateMean | undefined {
  const living = site.living(), climate = site.climate(), world = site.world();
  if (living) return climateFromGlobe(living.planet, living.globe);
  if (climate && world) return climateOverDryGround(climate, groundHeight(world, 0));
  return site.planet()?.giant ? { sampleAt: () => broken('a ball of gas is asked for no ground') } : undefined;
}

function noWeather(fault: WeatherError): null {
  switch (fault.kind) {
    case 'no-atmosphere': return null;
    case 'invalid-direction':
    case 'invalid-altitude':
    case 'invalid-span':
    case 'invalid-tile': return broken(`a field asks the weather a proper place, ${fault.kind}`);
    default: return unhandled(fault);
  }
}

function sampleWeatherAt(site: FieldSite): WeatherSample | null {
  if (lastSampleBySite.has(site)) return lastSampleBySite.get(site) ?? null;
  const dir = site.point.dir;
  if (!dir) return null;
  const ctx = resolveCache(site);
  if (!ctx) {
    lastSampleBySite.set(site, null);
    return null;
  }
  const altitudeM = site.point.altitudeM ?? 10;
  const res = weatherAt(ctx.world, ctx.climate, dir, altitudeM, site.time, {
    includeGusts: true,
    detailM: 50,
    storms: ctx.storms,
  });
  if (!res.ok) return noWeather(res.error);
  lastSampleBySite.set(site, res.value);
  return res.value;
}

const weather = entries('planet', 'globe', 'column at moment and height', 'one weather column', 'weatherAt → air, wind, clouds, storms');

export const weatherFields = [
  weather('physics', 'weatherPressure', 'Air pressure now at height', 'Pa', s => sampleWeatherAt(s)?.pressurePa,
    ['planet.pressure', 'planet.gravity', 'planet.mean'], log),
  weather('physics', 'weatherPressureAnomaly', 'Pressure anomaly from climate mean', 'Pa', s => sampleWeatherAt(s)?.pressureAnomalyPa,
    ['planet.pressure', 'planet.day']),
  weather('physics', 'weatherTemperature', 'Air temperature now at height', 'K', s => sampleWeatherAt(s)?.temperatureK,
    ['planet.warmth', 'planet.height', 'planet.day']),
  weather('physics', 'weatherWindSpeed', 'Wind speed now at height', 'm/s', s => sampleWeatherAt(s)?.wind.speedMS,
    ['planet.east', 'planet.north', 'planet.day', 'planet.pressure']),
  weather('physics', 'weatherWindEast', 'Eastward wind now at height', 'm/s', s => sampleWeatherAt(s)?.wind.eastMS,
    ['planet.east', 'planet.day']),
  weather('physics', 'weatherWindNorth', 'Northward wind now at height', 'm/s', s => sampleWeatherAt(s)?.wind.northMS,
    ['planet.north', 'planet.day']),
  weather('physics', 'weatherWindUp', 'Vertical wind now at height', 'm/s', s => sampleWeatherAt(s)?.wind.upMS,
    ['planet.height', 'planet.weatherWindSpeed']),
  weather('physics', 'turbulence', 'Air turbulence gust speed', 'm/s', s => {
    const w = sampleWeatherAt(s)?.wind;
    return w ? Math.hypot(w.gustMS[0], w.gustMS[1], w.gustMS[2]) + w.unresolvedGustRmsMS : undefined;
  }, ['planet.weatherWindSpeed', 'planet.pressure']),
  weather('physics', 'weatherMoisture', 'Relative humidity now at height', 'ratio', s => sampleWeatherAt(s)?.relativeHumidity,
    ['planet.moist', 'planet.weatherTemperature'], share),
  weather('physics', 'weatherCloudCover', 'Total cloud cover now', 'share', s => sampleWeatherAt(s)?.sky.cloudCoverTotal,
    ['planet.weatherMoisture', 'planet.weatherTemperature'], share),
  weather('physics', 'weatherCloudLow', 'Low cloud cover now', 'share', s => sampleWeatherAt(s)?.sky.cloudCoverLow,
    ['planet.heaps', 'planet.decks', 'planet.weatherMoisture'], share),
  weather('physics', 'weatherCloudMid', 'Middle cloud cover now', 'share', s => sampleWeatherAt(s)?.sky.cloudCoverMid,
    ['planet.weatherMoisture', 'planet.weatherFront'], share),
  weather('physics', 'weatherCloudHigh', 'High cloud cover now', 'share', s => sampleWeatherAt(s)?.sky.cloudCoverHigh,
    ['planet.high', 'planet.weatherMoisture'], share),
  weather('generation', 'weatherCloudKind', 'Dominant cloud kind now', 'kind', s => sampleWeatherAt(s)?.sky.dominantCloudKind,
    ['planet.weatherCloudCover', 'planet.weatherFront']),
  weather('physics', 'weatherRain', 'Precipitation rate reaching ground now', 'mm/h', s => sampleWeatherAt(s)?.sky.precipitation.groundRateMmH,
    ['planet.rain', 'planet.weatherCloudCover', 'planet.weatherFront']),
  weather('generation', 'weatherRainKind', 'Precipitation kind now', 'kind', s => sampleWeatherAt(s)?.sky.precipitation.kind,
    ['planet.weatherRain', 'planet.weatherTemperature']),
  weather('physics', 'weatherLightning', 'Lightning flash rate now', 'flashes/km²/h', s => sampleWeatherAt(s)?.sky.storm.flashRatePerKm2H,
    ['planet.weatherCloudCover', 'planet.weatherWindSpeed']),
  weather('physics', 'weatherDust', 'Airborne dust optical depth now', 'ratio', s => sampleWeatherAt(s)?.sky.dust.opticalDepth,
    ['planet.haze', 'planet.weatherWindSpeed']),
  weather('physics', 'weatherFront', 'Frontal lift intensity now', 'share', s => sampleWeatherAt(s)?.frontalLift,
    ['planet.weatherPressureAnomaly', 'planet.day'], share),
  weather('generation', 'weatherStorm', 'Nearest active storm name', 'kind', s => {
    const sample = sampleWeatherAt(s);
    return sample ? (sample.nearestStorm?.name ?? 'none') : undefined;
  }, ['planet.weatherPressureAnomaly']),
  weather('physics', 'weatherVisibility', 'Surface visibility now', 'm', s => sampleWeatherAt(s)?.sky.visibilityM,
    ['planet.weatherMoisture', 'planet.weatherDust', 'planet.weatherRain'], log),
];
