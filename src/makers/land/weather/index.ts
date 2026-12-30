export type { WeatherError } from './faults';
export {
  AMMONIA_VAPOUR,
  GAS_CONSTANT_J_MOL_K,
  hadleyEdgeRad,
  METHANE_VAPOUR,
  SILICATE_VAPOUR,
  specificGasConstant,
  validateAltitude,
  validateDirection,
  withAir,
  WATER_VAPOUR,
  type ClimateMean,
  type ClimateMeanSample,
  type GiantRecord,
  type GiantVortexRecord,
  type VapourRecord,
  type WeatherWorld,
} from './records';

export {
  giantVortexCenterAt,
  giantWeatherAt,
  type GiantCloudDeck,
  type GiantWeatherState,
} from './giant/index';

export {
  activeStormsAt,
  rossbyRadiusM,
  stormName,
  stormTrack,
  type StormKind,
  type StormRecord,
  type StormTrackPoint,
} from './sky/storms';

export {
  dominantFrontAt,
  frontalGeometryAt,
  stormVelocityAt,
  type FrontalGeometry,
} from './sky/fronts';

export {
  boundaryLayerSpeedFactor,
  busingerDyerPsiM,
  kaimalBandVariance,
  surfaceDrag,
} from './sky/gusts';

export {
  windAt,
  type WindOptions,
  type WindSample,
} from './sky/wind';

export {
  windForClouds,
  windForParticles,
  windForPlants,
  windForSand,
  windForWaves,
  type CloudWindView,
  type ParticleWindView,
  type PlantWindView,
  type SandWindView,
  type WaveWindView,
} from './sky/wind-views';

export {
  classifyHeapsName,
  classifySheetName,
  classifyStormName,
  CLOUD_KIND_CATALOGUE,
  cloudKindCodeOf,
  cloudKindNameOf,
  PRECIPITATION_CODES,
  precipitationCodeOf,
  precipitationKindOf,
  type CloudCause,
  type CloudHeaps,
  type CloudKindEntry,
  type CloudLayer,
  type CloudLevel,
  type ColumnProfileInput,
  type DustState,
  type FogCause,
  type FogState,
  type ParcelLift,
  type PrecipitationKind,
  type PrecipitationState,
  type SkyDiagnosis,
  type StormCloud,
  type UpperClouds,
} from './sky/cloud-kinds';

export { diagnoseSky } from './sky/clouds';

export {
  convectiveCellsAt,
  flashesInInterval,
  flashLightAt,
  speedOfSoundMS,
  thunderTiming,
  type ConvectiveCell,
  type LightningFlash,
  type LightningStormContext,
  type ThunderTiming,
} from './sky/storms/lightning';

export {
  weatherAt,
  type WeatherOptions,
  type WeatherSample,
} from './sky/column';

export {
  buildWeatherTile,
  TILE_CHANNELS,
  type WeatherLevel,
  type WeatherTile,
  type WeatherTileSpec,
} from './tiles';

export {
  explainWeatherAt,
  sampleWeatherTile,
  type FastWeatherPoint,
  type WeatherExplanation,
} from './tile-sample';
