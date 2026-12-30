import { clampValue } from '../math';

export type CloudLevel = 'low' | 'middle' | 'high' | 'vertical' | 'surface' | 'upper';

export type CloudCause =
  | 'convection'
  | 'front'
  | 'subsidence-deck'
  | 'orographic-wave'
  | 'mid-moisture'
  | 'high-ice'
  | 'storm-anvil'
  | 'rain-scud'
  | 'fire-plume'
  | 'fog'
  | 'upper-atmosphere';

export type PrecipitationKind =
  | 'none'
  | 'drizzle'
  | 'rain'
  | 'freezing-rain'
  | 'sleet'
  | 'snow'
  | 'hail';

export type FogCause = 'none' | 'radiation' | 'advection-sea' | 'steam' | 'upslope' | 'ice';

export interface CloudKindEntry {
  readonly code: number;
  readonly name: string;
  readonly level: CloudLevel;
  readonly cause: CloudCause;
  readonly icePhase: 'liquid' | 'mixed' | 'ice';
}

// source: WMO International Cloud Atlas; OLD-whole-weather kinds.rs (40 cloud kinds and weather forms)
export const CLOUD_KIND_CATALOGUE: readonly CloudKindEntry[] = [
  { code: 0, name: 'Clear', level: 'low', cause: 'subsidence-deck', icePhase: 'liquid' },
  { code: 1, name: 'Cumulus humilis', level: 'low', cause: 'convection', icePhase: 'liquid' },
  { code: 2, name: 'Cumulus mediocris', level: 'low', cause: 'convection', icePhase: 'liquid' },
  { code: 3, name: 'Cumulus congestus', level: 'low', cause: 'convection', icePhase: 'mixed' },
  { code: 4, name: 'Cumulus fractus', level: 'low', cause: 'convection', icePhase: 'liquid' },
  { code: 5, name: 'Stratus nebulosus', level: 'low', cause: 'subsidence-deck', icePhase: 'liquid' },
  { code: 6, name: 'Stratus fractus', level: 'low', cause: 'rain-scud', icePhase: 'liquid' },
  { code: 7, name: 'Stratocumulus stratiformis opacus', level: 'low', cause: 'subsidence-deck', icePhase: 'liquid' },
  { code: 8, name: 'Stratocumulus stratiformis perlucidus', level: 'low', cause: 'subsidence-deck', icePhase: 'liquid' },
  { code: 9, name: 'Stratocumulus stratiformis translucidus', level: 'low', cause: 'subsidence-deck', icePhase: 'liquid' },
  { code: 10, name: 'Stratocumulus stratiformis undulatus', level: 'low', cause: 'subsidence-deck', icePhase: 'liquid' },
  { code: 11, name: 'Stratocumulus stratiformis lacunosus', level: 'low', cause: 'subsidence-deck', icePhase: 'liquid' },
  { code: 12, name: 'Stratocumulus castellanus', level: 'low', cause: 'subsidence-deck', icePhase: 'liquid' },
  { code: 13, name: 'Stratocumulus lenticularis', level: 'low', cause: 'orographic-wave', icePhase: 'liquid' },
  { code: 14, name: 'Altostratus translucidus', level: 'middle', cause: 'front', icePhase: 'mixed' },
  { code: 15, name: 'Altostratus opacus', level: 'middle', cause: 'front', icePhase: 'mixed' },
  { code: 16, name: 'Altocumulus stratiformis perlucidus', level: 'middle', cause: 'mid-moisture', icePhase: 'liquid' },
  { code: 17, name: 'Altocumulus stratiformis translucidus', level: 'middle', cause: 'mid-moisture', icePhase: 'liquid' },
  { code: 18, name: 'Altocumulus stratiformis opacus', level: 'middle', cause: 'mid-moisture', icePhase: 'liquid' },
  { code: 19, name: 'Altocumulus stratiformis undulatus', level: 'middle', cause: 'mid-moisture', icePhase: 'liquid' },
  { code: 20, name: 'Altocumulus stratiformis lacunosus', level: 'middle', cause: 'mid-moisture', icePhase: 'liquid' },
  { code: 21, name: 'Altocumulus castellanus', level: 'middle', cause: 'mid-moisture', icePhase: 'mixed' },
  { code: 22, name: 'Altocumulus floccus', level: 'middle', cause: 'mid-moisture', icePhase: 'mixed' },
  { code: 23, name: 'Altocumulus lenticularis', level: 'middle', cause: 'orographic-wave', icePhase: 'liquid' },
  { code: 24, name: 'Nimbostratus', level: 'middle', cause: 'front', icePhase: 'mixed' },
  { code: 25, name: 'Cirrus fibratus', level: 'high', cause: 'high-ice', icePhase: 'ice' },
  { code: 26, name: 'Cirrus uncinus', level: 'high', cause: 'high-ice', icePhase: 'ice' },
  { code: 27, name: 'Cirrus spissatus', level: 'high', cause: 'high-ice', icePhase: 'ice' },
  { code: 28, name: 'Cirrus castellanus', level: 'high', cause: 'high-ice', icePhase: 'ice' },
  { code: 29, name: 'Cirrus floccus', level: 'high', cause: 'high-ice', icePhase: 'ice' },
  { code: 30, name: 'Cirrostratus fibratus', level: 'high', cause: 'front', icePhase: 'ice' },
  { code: 31, name: 'Cirrostratus nebulosus', level: 'high', cause: 'front', icePhase: 'ice' },
  { code: 32, name: 'Cirrocumulus stratiformis', level: 'high', cause: 'high-ice', icePhase: 'ice' },
  { code: 33, name: 'Cirrocumulus stratiformis undulatus', level: 'high', cause: 'high-ice', icePhase: 'ice' },
  { code: 34, name: 'Cirrocumulus stratiformis lacunosus', level: 'high', cause: 'high-ice', icePhase: 'ice' },
  { code: 35, name: 'Cirrocumulus lenticularis', level: 'high', cause: 'orographic-wave', icePhase: 'ice' },
  { code: 36, name: 'Cumulonimbus calvus', level: 'vertical', cause: 'convection', icePhase: 'mixed' },
  { code: 37, name: 'Cumulonimbus capillatus', level: 'vertical', cause: 'convection', icePhase: 'mixed' },
  { code: 38, name: 'Cumulonimbus capillatus incus', level: 'vertical', cause: 'storm-anvil', icePhase: 'ice' },
  { code: 39, name: 'Cumulus flammagenitus', level: 'vertical', cause: 'fire-plume', icePhase: 'mixed' },
  { code: 40, name: 'Cumulonimbus flammagenitus', level: 'vertical', cause: 'fire-plume', icePhase: 'ice' },
];

export const PRECIPITATION_CODES: readonly PrecipitationKind[] = [
  'none', 'drizzle', 'rain', 'freezing-rain', 'sleet', 'snow', 'hail',
];

export function cloudKindCodeOf(name: string): number {
  const exact = CLOUD_KIND_CATALOGUE.find(entry => entry.name === name);
  if (exact) return exact.code;
  const prefix = CLOUD_KIND_CATALOGUE.find(entry => name.startsWith(entry.name));
  return prefix ? prefix.code : 0;
}

export function cloudKindNameOf(code: number): string {
  const idx = clampValue(Math.round(code), 0, CLOUD_KIND_CATALOGUE.length - 1);
  return CLOUD_KIND_CATALOGUE[idx]!.name;
}

export function precipitationCodeOf(kind: PrecipitationKind): number {
  const idx = PRECIPITATION_CODES.indexOf(kind);
  return idx >= 0 ? idx : 0;
}

export function precipitationKindOf(code: number): PrecipitationKind {
  const idx = clampValue(Math.round(code), 0, PRECIPITATION_CODES.length - 1);
  return PRECIPITATION_CODES[idx]!;
}

export interface CloudLayer {
  readonly structure?: {
    readonly lifted: number; readonly shearPerS: number; readonly depthScale: number; readonly wavelengthM: number;
    readonly belowEastMS: number; readonly belowNorthMS: number;
  };
  readonly wave?: { eastMS: number; northMS: number };
  readonly grains?: import('./crest').GrainField;
  readonly radiusUm?: number;
  readonly flow?: import('./flow').ParcelFlow;
  readonly condensate?: import('../records').VapourRecord;
  readonly baseM: number;
  readonly topM: number;
  readonly cover: number;
  readonly extinctionPerKm: number;
  readonly iceShare: number;
  readonly cellWidthM: number;
  readonly lumpiness: number;
  readonly rolls: number;
  readonly turrets: number;
  readonly fray: number;
  readonly virgaDepthM: number;
  readonly holes: number;
  readonly billowHeightM: number;
  readonly cavumPits: number;
  readonly driftEastMS: number;
  readonly driftNorthMS: number;
  readonly cause: CloudCause;
  readonly kindName: string;
}

export interface CloudHeaps {
  readonly flow?: import('./flow').ParcelFlow;
  readonly baseM: number;
  readonly depthM: number;
  readonly cover: number;
  readonly halfWidthM: number;
  readonly vigour: number;
  readonly streetAlignment: number;
  readonly torn: number;
  readonly kindName: string;
}

export interface StormCloud {
  readonly flow?: import('./flow').ParcelFlow;
  readonly intensity: number;
  readonly baseM: number;
  readonly topM: number;
  readonly coreHalfWidthM: number;
  readonly updraughtMS: number;
  readonly shear6kmMS: number;
  readonly rotation: number;
  readonly gustFrontMS: number;
  readonly shelfCloud: number;
  readonly rollCloud: number;
  readonly mammatus: number;
  readonly wallCloud: number;
  readonly funnelCloud: number;
  readonly pileusCap: number;
  readonly anvilShare: number;
  readonly anvilReachM: number;
  readonly rainRateMmH: number;
  readonly hailIndex: number;
  readonly flashRatePerKm2H: number;
  readonly kindName: string;
}

export interface PrecipitationState {
  readonly kind: PrecipitationKind;
  readonly cloudBaseRateMmH: number;
  readonly groundRateMmH: number;
  readonly cloudBaseM: number;
  readonly showeriness: number;
  readonly virga: boolean;
}

export interface FogState {
  readonly flow?: import('./drainage').FogFlow;
  readonly driftEastMS?: number;
  readonly driftNorthMS?: number;
  readonly depthM: number;
  readonly extinctionPerKm: number;
  readonly cause: FogCause;
  readonly intensity: number;
  readonly iceShare: number;
}

export interface UpperClouds {
  readonly nacreousStrength: number;
  readonly noctilucentStrength: number;
}

export interface DustState {
  readonly opticalDepth: number;
  readonly haboobWall: number;
  readonly devils: number;
  readonly stormActive: boolean;
}

export interface ParcelLift {
  readonly lclM: number;
  readonly lfcM: number;
  readonly equilibriumM: number;
  readonly capeJKg: number;
  readonly cinJKg: number;
  readonly baseTemperatureK: number;
  readonly freezingLevelM: number;
  readonly glaciationLevelM: number;
}

export interface VerticalColumnArrays {
  readonly heightsM: Float64Array;
  readonly temperatureK: Float64Array;
  readonly pressurePa: Float64Array;
  readonly mixingRatio: Float64Array;
  readonly relativeHumidity: Float64Array;
  readonly windEastMS: Float64Array;
  readonly windNorthMS: Float64Array;
  readonly verticalWindMS: Float64Array;
}

export interface ColumnProfileInput extends VerticalColumnArrays {
  readonly hemisphereSinDeclination?: number;
  readonly lift: ParcelLift;
  readonly surfaceTemperatureK: number;
  readonly groundTemperatureK: number;
  readonly dewPointK: number;
  readonly sensibleHeatFluxWM2: number;
  readonly previousHeatFluxWM2: number;
  readonly mixedDepthM: number;
  readonly inversionLidM: number;
  readonly inversionJumpK: number;
  readonly tropopauseM: number;
  readonly surfaceWindMS: number;
  readonly nightChillK: number;
  readonly coldPoolDepthM: number;
  readonly seaAirDiffK: number;
  readonly frontalLift: number;
  readonly frontalBaseM: number;
  readonly frontalTopM: number;
  readonly coldFrontProximity: number;
  readonly anticycloneCalm: number;
  readonly midMoisture: number;
  readonly midBaseM: number;
  readonly midDepthM: number;
  readonly highMoisture: number;
  readonly highBaseM: number;
  readonly highDepthM: number;
  readonly ridgeWaveAmpM: number;
  readonly ridgeWavelengthM: number;
  readonly dustStormBoost: number;
  readonly tropicalWetness: number;
  readonly solarElevationDeg: number;
  readonly seasonSummer: number;
  readonly absLatDeg: number;
}

export interface SkyDiagnosis {
  readonly sheets: readonly CloudLayer[];
  readonly heaps: CloudHeaps;
  readonly storm: StormCloud;
  readonly precipitation: PrecipitationState;
  readonly fog: FogState;
  readonly upper: UpperClouds;
  readonly dust: DustState;
  readonly visibilityM: number;
  readonly dewIntensity: number;
  readonly frostIntensity: number;
  readonly contrailPersistence: number;
  readonly cloudCoverLow: number;
  readonly cloudCoverMid: number;
  readonly cloudCoverHigh: number;
  readonly cloudCoverTotal: number;
  readonly dominantCloudKind: string;
  readonly activePhenomena: readonly string[];
}

export function classifySheetName(layer: Omit<CloudLayer, 'kindName'>, depthScale: number): string {
  // source: WMO International Cloud Atlas classification rules (whole-weather kinds.rs named())
  const midKm = 0.5 * (layer.baseM + layer.topM) / (1000 * depthScale);
  const thickKm = (layer.topM - layer.baseM) / (1000 * depthScale);
  const opticalDepth = layer.extinctionPerKm * ((layer.topM - layer.baseM) / 1000) * layer.cover;

  if (layer.cause === 'orographic-wave') {
    const genus = layer.iceShare > 0.5 ? 'Cirrocumulus' : layer.baseM / (1000 * depthScale) > 2.2 ? 'Altocumulus' : 'Stratocumulus';
    return `${genus} lenticularis`;
  }
  if (layer.cause === 'rain-scud') return 'Stratus fractus';

  const angularDeg = 57.29578 * (layer.cellWidthM / Math.max(layer.baseM * 2, 100));
  let genus: string;
  if (layer.cause === 'front') {
    if (layer.baseM / (1000 * depthScale) < 2.6 && thickKm > 3.0 && opticalDepth > 8) genus = 'Nimbostratus';
    else if (layer.iceShare > 0.65) genus = 'Cirrostratus';
    else genus = 'Altostratus';
  } else if (layer.iceShare > 0.5) {
    if (layer.lumpiness < 0.55) genus = layer.cover > 0.88 && thickKm > 0.5 ? 'Cirrostratus' : 'Cirrus';
    else if (angularDeg < 1.6) genus = 'Cirrocumulus';
    else genus = 'Cirrus';
  } else if (midKm > 2.2) {
    if (layer.lumpiness > 0.25) genus = angularDeg < 1.0 ? 'Cirrocumulus' : 'Altocumulus';
    else genus = 'Altostratus';
  } else if (layer.lumpiness > 0.3) {
    genus = 'Stratocumulus';
  } else {
    genus = 'Stratus';
  }

  let name = genus;
  const isCellular = genus === 'Altocumulus' || genus === 'Stratocumulus' || genus === 'Cirrocumulus';
  if (genus === 'Stratus') name += layer.cover < 0.6 ? ' fractus' : ' nebulosus';
  if (genus === 'Cirrostratus') name += layer.fray > 0.45 ? ' fibratus' : ' nebulosus';
  if (genus === 'Cirrus') {
    if (opticalDepth > 2.2) name += ' spissatus';
    else if (layer.turrets > 0.55) name += ' castellanus';
    else if (layer.virgaDepthM > 500 && layer.cover < 0.65) name += ' uncinus';
    else if (layer.lumpiness > 0.5) name += ' floccus';
    else name += ' fibratus';
  }
  if (isCellular) {
    if (layer.turrets > 0.55) name += layer.virgaDepthM > 250 ? ' floccus' : ' castellanus';
    else if (layer.holes > 0.4) name += ' stratiformis lacunosus';
    else name += ' stratiformis';
    if (layer.rolls > 0.5 && layer.turrets <= 0.55) name += ' undulatus';
  }
  if (genus === 'Altocumulus' || genus === 'Stratocumulus' || genus === 'Altostratus') {
    if (opticalDepth > 13) name += ' opacus';
    else if (layer.cover < 0.8 && isCellular) name += ' perlucidus';
    else name += ' translucidus';
  }
  if (layer.virgaDepthM > 350 && !genus.startsWith('Cirr') && genus !== 'Nimbostratus') name += ' virga';
  if (layer.billowHeightM > 120) name += ' fluctus';
  return name;
}

export function classifyHeapsName(depthM: number, torn: number, depthScale: number): string {
  const ratio = depthM / (1000 * depthScale);
  if (torn > 0.6) return 'Cumulus fractus';
  if (ratio < 0.55) return 'Cumulus humilis';
  if (ratio < 1.7) return 'Cumulus mediocris';
  return 'Cumulus congestus';
}

export function classifyStormName(storm: Omit<StormCloud, 'kindName'>): string {
  let name = storm.anvilShare > 0.55
    ? 'Cumulonimbus capillatus incus'
    : storm.anvilShare > 0.05
      ? 'Cumulonimbus capillatus'
      : 'Cumulonimbus calvus';
  if (storm.mammatus > 0.5) name += ' mamma';
  if (storm.shelfCloud > 0.5) name += ' arcus';
  if (storm.wallCloud > 0.5) name += ' murus';
  if (storm.funnelCloud > 0.5) name += ' tuba';
  if (storm.pileusCap > 0.5) name += ' pileus';
  return name;
}
