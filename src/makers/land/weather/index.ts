export type { WeatherError } from './faults';
export {
  AMMONIA_VAPOUR,
  METHANE_VAPOUR,
  SILICATE_VAPOUR,
  WATER_VAPOUR,
  type ClimateMean,
  type VapourRecord,
  type WeatherWorld,
} from './records';

export {
  activeStormsAt,
  stormTrack,
  type StormRecord,
  type StormTrackPoint,
} from './sky/storms';

export { windAt } from './sky/wind';

export {
  windForClouds,
  windForParticles,
  windForPlants,
  windForSand,
  windForWaves,
  type WaveWindView,
} from './sky/wind-views';

export { CLOUD_KIND_CATALOGUE } from './sky/cloud-kinds';

export {
  flashesInInterval,
  flashLightAt,
  thunderTiming,
} from './sky/storms/lightning';

export {
  weatherAt,
  windOfColumn,
  type WeatherSample,
} from './sky/column';

export {
  buildWeatherTile,
  TILE_CHANNELS,
} from './tiles';

export {
  explainWeather,
  sampleWeatherTile,
} from './tile-sample';
