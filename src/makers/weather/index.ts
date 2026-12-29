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
  type GiantBandProfile,
  type GiantVortexRecord,
  type VapourRecord,
  type WeatherWorld,
} from './records';

export {
  GIANT_PROFILES,
  giantProfileFor,
  giantVortexCenterAt,
  giantWeatherAt,
  type GiantCloudDeck,
  type GiantWeatherState,
} from './giants';

export {
  activeStormsAt,
  dominantFrontAt,
  frontalGeometryAt,
  rossbyRadiusM,
  stormName,
  stormTrack,
  stormVelocityAt,
  type FrontalGeometry,
  type StormKind,
  type StormRecord,
  type StormTrackPoint,
} from './storms';

export {
  boundaryLayerSpeedFactor,
  busingerDyerPsiM,
  kaimalBandVariance,
  surfaceDrag,
  windAt,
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
  type WindOptions,
  type WindSample,
} from './wind';

export {
  classifyHeapsName,
  classifySheetName,
  classifyStormName,
  CLOUD_KIND_CATALOGUE,
  cloudKindCodeOf,
  cloudKindNameOf,
  diagnoseSky,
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
} from './clouds';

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
} from './lightning';

export {
  weatherAt,
  type WeatherOptions,
  type WeatherSample,
} from './column';

export {
  buildWeatherTile,
  explainWeatherAt,
  sampleWeatherTile,
  TILE_CHANNELS,
  type FastWeatherPoint,
  type WeatherExplanation,
  type WeatherLevel,
  type WeatherTile,
  type WeatherTileSpec,
} from './tiles';
