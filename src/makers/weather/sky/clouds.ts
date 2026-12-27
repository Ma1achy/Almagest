import {
  clamp01,
  clampValue,
  depthScaleRatio,
  dryLapseRateKM,
  iceSaturationVapourPressurePa,
  lerpValue,
  moistLapseRateKM,
  saturationMixingRatio,
  saturationVapourPressurePa,
  smoothRange,
} from '../math';
import {
  specificGasConstant,
  WATER_VAPOUR,
  type ClimateMeanSample,
  type WeatherWorld,
} from '../records';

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

export interface ColumnProfileInput {
  readonly heightsM: Float64Array;
  readonly temperatureK: Float64Array;
  readonly pressurePa: Float64Array;
  readonly mixingRatio: Float64Array;
  readonly relativeHumidity: Float64Array;
  readonly windEastMS: Float64Array;
  readonly windNorthMS: Float64Array;
  readonly verticalWindMS: Float64Array;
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

export function readProfile(heightsM: Float64Array, values: Float64Array, altitudeM: number): number {
  const n = heightsM.length;
  if (altitudeM <= heightsM[0]!) return values[0]!;
  if (altitudeM >= heightsM[n - 1]!) return values[n - 1]!;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (heightsM[mid]! <= altitudeM) lo = mid;
    else hi = mid;
  }
  const t = (altitudeM - heightsM[lo]!) / Math.max(heightsM[hi]! - heightsM[lo]!, 1e-6);
  return values[lo]! + (values[hi]! - values[lo]!) * t;
}

function stabilityN2(world: WeatherWorld, col: ColumnProfileInput, altitudeM: number, halfSpanM: number): number {
  const tLow = readProfile(col.heightsM, col.temperatureK, Math.max(0, altitudeM - halfSpanM));
  const tHigh = readProfile(col.heightsM, col.temperatureK, altitudeM + halfSpanM);
  const tMid = readProfile(col.heightsM, col.temperatureK, altitudeM);
  const dTdz = (tHigh - tLow) / Math.max(2 * halfSpanM, 10);
  return (world.gravityMS2 / Math.max(tMid, 30)) * (dTdz + dryLapseRateKM(world));
}

function shearMag(col: ColumnProfileInput, altitudeM: number, halfSpanM: number): number {
  const du = readProfile(col.heightsM, col.windEastMS, altitudeM + halfSpanM)
    - readProfile(col.heightsM, col.windEastMS, Math.max(0, altitudeM - halfSpanM));
  const dv = readProfile(col.heightsM, col.windNorthMS, altitudeM + halfSpanM)
    - readProfile(col.heightsM, col.windNorthMS, Math.max(0, altitudeM - halfSpanM));
  return Math.hypot(du, dv) / Math.max(2 * halfSpanM, 10);
}

function vapourLoadRelative(world: WeatherWorld, col: ColumnProfileInput, altitudeM: number): number {
  const t = readProfile(col.heightsM, col.temperatureK, altitudeM);
  const p = readProfile(col.heightsM, col.pressurePa, altitudeM);
  const qs = saturationMixingRatio(world, t, p);
  const rho = p / (specificGasConstant(world) * Math.max(t, 25));
  return ((qs * rho) / 0.0094) * Math.min(WATER_VAPOUR.liquidDensityKgM3 / world.vapour.liquidDensityKgM3, 3);
}

function liquidExtinctionPerKm(
  world: WeatherWorld,
  col: ColumnProfileInput,
  altitudeM: number,
  thicknessM: number,
  dropRadiusUm: number,
): number {
  // source: adiabatic liquid water content with 0.66 entrainment factor (whole-weather kinds.rs)
  const t = readProfile(col.heightsM, col.temperatureK, altitudeM);
  const p = readProfile(col.heightsM, col.pressurePa, altitudeM);
  const gammaDiff = dryLapseRateKM(world) - moistLapseRateKM(world, t, p);
  const dqDz = (gammaDiff * world.heatCapacityJKgK) / world.vapour.latentHeatJKg;
  const rho = p / (specificGasConstant(world) * Math.max(t, 25));
  const lwcKgM3 = 0.66 * dqDz * thicknessM * rho;
  const extPerKm = (1.5 * lwcKgM3 * 1e6) / (dropRadiusUm * world.vapour.liquidDensityKgM3);
  return clampValue(extPerKm, 0, 90);
}

function iceExtinctionPerKm(world: WeatherWorld, temperatureK: number, pressurePa: number): number {
  const qs = saturationMixingRatio(world, temperatureK, pressurePa);
  const rho = pressurePa / (specificGasConstant(world) * Math.max(temperatureK, 25));
  // source: cirrus crystal effective radius ~40 um (whole-weather kinds.rs)
  return clampValue((1.5 * 0.05 * qs * rho * 1e6) / (40 * 1000), 0.02, 6);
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

function buildMoistureLayer(
  world: WeatherWorld,
  col: ColumnProfileInput,
  damp: number,
  baseM: number,
  topM: number,
  liftedShare: number,
  cause: CloudCause,
  depthScale: number,
): CloudLayer {
  const midM = 0.5 * (baseM + topM);
  const t = readProfile(col.heightsM, col.temperatureK, midM);
  const p = readProfile(col.heightsM, col.pressurePa, midM);
  const tempOverFreeze = t - world.vapour.triplePointK;
  const iceShare = smoothRange(-19, -33, tempOverFreeze);
  const thickM = Math.max(topM - baseM, 60);
  const n2 = stabilityN2(world, col, midM, 300 * depthScale);
  const shear = shearMag(col, midM, 350 * depthScale);
  const richardson = n2 / Math.max(shear * shear, 1e-8);

  const turnover = Math.max((1 - liftedShare) * smoothRange(1.1e-4, 0.4e-4, Math.max(0, n2) * 0.5), (1 - liftedShare) * 0.55);
  const aboveN2 = stabilityN2(world, col, topM + 350 * depthScale, 300 * depthScale);
  const moistN2 = (world.gravityMS2 / Math.max(t, 30)) * (dryLapseRateKM(world) - moistLapseRateKM(world, t, p));
  const turrets = smoothRange(1.25, 0.88, aboveN2 / Math.max(moistN2, 1e-6)) * (1 - liftedShare);
  const cellWidthM = clampValue(3.1 * Math.min(thickM, 550 * depthScale), 100, 2400) * lerpValue(1, 0.55, iceShare);

  const underRh = readProfile(col.heightsM, col.relativeHumidity, Math.max(0, baseM - 500 * depthScale));
  const coldDrop = smoothRange(-6, -14, tempOverFreeze);
  const virgaDepthM = coldDrop * lerpValue(100, 1900, smoothRange(0.3, 0.85, underRh))
    * Math.max(smoothRange(100, 450, thickM / depthScale), 0.75 * iceShare) * depthScale;
  const rolls = smoothRange(0.0016, 0.005, shear) * (1 - 0.5 * turrets);
  const cover = smoothRange(0.76, 1.05, damp);
  const sinkMS = readProfile(col.heightsM, col.verticalWindMS, midM);
  const holes = (1 - liftedShare) * (1 - iceShare) * smoothRange(-0.002, -0.015, sinkMS) * smoothRange(0.4, 0.75, cover) * (1 - rolls);
  const ext = lerpValue(
    Math.max(liquidExtinctionPerKm(world, col, baseM, 0.55 * thickM, 8), 6 * smoothRange(0.002, 0.02, vapourLoadRelative(world, col, baseM))),
    iceExtinctionPerKm(world, t, p) * lerpValue(1, 1.7, smoothRange(500, 3000, thickM)),
    iceShare,
  );
  const billowHeightM = richardson < 0.55 && thickM > 60
    ? 0.34 * clampValue(2160 * depthScale * clampValue(shear / 0.012, 0.4, 1.5), 600, 6000) * smoothRange(0.55, 0.22, richardson)
    : 0;
  const cavumPits = (1 - iceShare) * smoothRange(-11, -16, tempOverFreeze) * smoothRange(0.55, 0.9, cover) * smoothRange(700, 350, thickM / depthScale) * (1 - liftedShare);

  const partial: Omit<CloudLayer, 'kindName'> = {
    baseM,
    topM,
    cover,
    extinctionPerKm: ext,
    iceShare,
    cellWidthM,
    lumpiness: clamp01(turnover * (1 - 0.45 * iceShare)),
    rolls,
    turrets,
    fray: Math.max(lerpValue(0.25, 0.8, smoothRange(0.8, 0.35, underRh)), 0.7 * iceShare),
    virgaDepthM,
    holes,
    billowHeightM,
    cavumPits,
    driftEastMS: readProfile(col.heightsM, col.windEastMS, midM),
    driftNorthMS: readProfile(col.heightsM, col.windNorthMS, midM),
    cause,
  };
  return { ...partial, kindName: classifySheetName(partial, depthScale) };
}

// source: mean rain of the Earth, 2.7 mm a day (Adler and others 2017)
const EARTH_RAIN_MMH = 2.7 / 24;
// source: of rain that loses more than this on its way, only streaks are seen (virga)
const ALL_LOST = 0.9;

export function diagnoseSky(
  world: WeatherWorld,
  col: ColumnProfileInput,
  climate: ClimateMeanSample,
  rainShare: number,
): SkyDiagnosis {
  const depthScale = clampValue(depthScaleRatio(world), 0.4, 6);
  const sheets: CloudLayer[] = [];
  const activePhenomena: string[] = [];
  const lclM = col.lift.lclM > 0 ? col.lift.lclM : 99000;
  const leeFactor = 1 - 0.85 * clamp01(-climate.upwindSlope * 1.4);
  const upliftBoost = Math.max(0, climate.upwindSlope) * 0.45;

  const nearTopRh = Math.max(
    readProfile(col.heightsM, col.relativeHumidity, col.mixedDepthM * 0.95),
    readProfile(col.heightsM, col.relativeHumidity, col.mixedDepthM * 0.8),
  );
  const sheetBaseM = Math.min(lclM, col.mixedDepthM);
  const capped = smoothRange(1.5, 5.0, col.inversionJumpK);
  const deckRaw = smoothRange(0.92, 1.04, nearTopRh + 0.14 * upliftBoost)
    * smoothRange(30 * depthScale, 140 * depthScale, col.mixedDepthM - sheetBaseM)
    * lerpValue(0.55, 1.0, capped);
  const deckCover = clamp01((0.55 * deckRaw + 0.45 * climate.meanDecksCover * (1 + 0.45 * col.frontalLift - 0.45 * col.anticycloneCalm)) * leeFactor);
  if (deckCover > 0.04 && sheetBaseM < 3000 * depthScale) {
    const thickM = clampValue(Math.max(col.mixedDepthM - sheetBaseM, 180 * depthScale), 80, 1300 * depthScale);
    const windAtFoot = Math.hypot(
      readProfile(col.heightsM, col.windEastMS, sheetBaseM),
      readProfile(col.heightsM, col.windNorthMS, sheetBaseM),
    );
    const plain = smoothRange(420 * depthScale, 140 * depthScale, sheetBaseM) * smoothRange(550 * depthScale, 200 * depthScale, thickM);
    const deckPartial: Omit<CloudLayer, 'kindName'> = {
      baseM: sheetBaseM,
      topM: sheetBaseM + thickM,
      cover: deckCover,
      extinctionPerKm: Math.max(liquidExtinctionPerKm(world, col, sheetBaseM, 0.6 * thickM, 9), 8 * smoothRange(0.004, 0.05, vapourLoadRelative(world, col, sheetBaseM))),
      iceShare: 0,
      cellWidthM: clampValue(3.4 * thickM, 350, 5000),
      lumpiness: 1 - plain,
      rolls: smoothRange(6, 13, windAtFoot) * (1 - plain),
      turrets: 0.25 * smoothRange(0, 40, col.lift.capeJKg),
      fray: lerpValue(0.25, 0.75, plain),
      virgaDepthM: 0,
      holes: 0,
      billowHeightM: 0,
      cavumPits: 0,
      driftEastMS: readProfile(col.heightsM, col.windEastMS, sheetBaseM),
      driftNorthMS: readProfile(col.heightsM, col.windNorthMS, sheetBaseM),
      cause: 'subsidence-deck',
    };
    sheets.push({ ...deckPartial, kindName: classifySheetName(deckPartial, depthScale) });
  }

  const liveFlux = Math.max(0, 0.55 * Math.max(0, col.previousHeatFluxWM2) + 0.45 * Math.max(0, col.sensibleHeatFluxWM2));
  const overshoot = (col.mixedDepthM * 1.18 - lclM) / (1000 * depthScale);
  const force = smoothRange(-0.08, 0.35, overshoot) * smoothRange(10, 85, liveFlux);
  const floatM = col.lift.equilibriumM > lclM ? col.lift.equilibriumM - lclM : 0;
  const freeConvect = col.lift.capeJKg > 25 && col.lift.cinJKg < 15 + 0.12 * liveFlux + 70 * col.coldFrontProximity;
  let heapDepthM = Math.max((100 + 550 * Math.max(0, overshoot)) * depthScale, freeConvect ? 0.72 * floatM : 0.32 * Math.min(floatM, 1200 * depthScale));
  if (col.inversionLidM > lclM) {
    heapDepthM = lerpValue(heapDepthM, Math.min(heapDepthM, col.inversionLidM - lclM + 180 * depthScale), smoothRange(1, 6, col.inversionJumpK));
  }
  const vapourFactor = smoothRange(0.004, 0.05, vapourLoadRelative(world, col, Math.min(lclM, 6000 * depthScale)));
  const heapCoverRaw = vapourFactor * force * (0.14 + 0.42 * smoothRange(0.5, 0.9, readProfile(col.heightsM, col.relativeHumidity, Math.min(lclM, col.mixedDepthM)))) * (1 - 0.6 * deckCover);
  const heapCover = clamp01((0.55 * heapCoverRaw + 0.45 * climate.meanHeapsCover * (0.65 + 0.7 * smoothRange(0, 120, liveFlux)) * (1 - 0.5 * col.anticycloneCalm)) * leeFactor);
  const torn = smoothRange(6, 13, col.surfaceWindMS) * smoothRange(600 * depthScale, 250 * depthScale, heapDepthM);
  const heaps: CloudHeaps = heapCover > 0.02 && lclM < 6000 * depthScale
    ? {
      baseM: lclM,
      depthM: Math.min(heapDepthM, 5500 * depthScale),
      cover: heapCover,
      halfWidthM: Math.min(0.3 * Math.min(lclM, 2200 * depthScale) + 0.26 * heapDepthM, 1700 * depthScale),
      vigour: smoothRange(-0.6, 0.6, (col.sensibleHeatFluxWM2 + 25) / (col.previousHeatFluxWM2 + 20) - 0.75),
      streetAlignment: smoothRange(5, 11, col.surfaceWindMS) * smoothRange(800, 160, col.lift.capeJKg),
      torn,
      kindName: classifyHeapsName(Math.min(heapDepthM, 5500 * depthScale), torn, depthScale),
    }
    : { baseM: 0, depthM: 0, cover: 0, halfWidthM: 0, vigour: 0, streetAlignment: 0, torn: 0, kindName: 'Clear' };

  const stormTrigger = smoothRange(110, 850, col.lift.capeJKg)
    * smoothRange(3000 * depthScale, 5500 * depthScale, col.lift.equilibriumM - lclM)
    * smoothRange(0, 1, (12 + 0.25 * liveFlux + 130 * col.coldFrontProximity + 50 * col.tropicalWetness - col.lift.cinJKg) / 40);
  const stormIntensity = clamp01(stormTrigger * vapourFactor * Math.max(smoothRange(20, 130, liveFlux), col.coldFrontProximity, col.tropicalWetness));
  let storm: StormCloud = {
    intensity: 0, baseM: 0, topM: 0, coreHalfWidthM: 0, updraughtMS: 0, shear6kmMS: 0,
    rotation: 0, gustFrontMS: 0, shelfCloud: 0, rollCloud: 0, mammatus: 0, wallCloud: 0,
    funnelCloud: 0, pileusCap: 0, anvilShare: 0, anvilReachM: 0, rainRateMmH: 0, hailIndex: 0,
    flashRatePerKm2H: 0, kindName: 'Clear',
  };
  if (stormIntensity > 0.04) {
    const updraughtMS = 0.55 * Math.sqrt(Math.max(2 * col.lift.capeJKg, 1));
    const du6 = readProfile(col.heightsM, col.windEastMS, 6000 * depthScale) - col.windEastMS[0]!;
    const dv6 = readProfile(col.heightsM, col.windNorthMS, 6000 * depthScale) - col.windNorthMS[0]!;
    const shear6kmMS = Math.hypot(du6, dv6);
    const rotation = smoothRange(14, 26, shear6kmMS) * smoothRange(700, 1800, col.lift.capeJKg);
    const dryMid = 1 - readProfile(col.heightsM, col.relativeHumidity, 4000 * depthScale);
    const gustFrontMS = 26 * stormIntensity * (0.35 + dryMid) * Math.max(0.25, smoothRange(300, 2200, col.lift.capeJKg));
    const topM = Math.min(col.lift.equilibriumM + 0.1 * updraughtMS * updraughtMS, col.tropopauseM + 1500 * depthScale);
    const anvilShare = col.lift.freezingLevelM > 0
      ? smoothRange(0, 1200 * depthScale, col.lift.equilibriumM - Math.max(col.lift.glaciationLevelM, col.lift.freezingLevelM + 1000 * depthScale))
      : 0;
    const anvilWind = Math.hypot(
      readProfile(col.heightsM, col.windEastMS, 0.92 * col.lift.equilibriumM),
      readProfile(col.heightsM, col.windNorthMS, 0.92 * col.lift.equilibriumM),
    );
    const belowAnvilRh = readProfile(col.heightsM, col.relativeHumidity, 0.72 * col.lift.equilibriumM);
    const shelfCloud = smoothRange(12, 20, gustFrontMS) * smoothRange(0.55, 0.8, col.relativeHumidity[0]!);
    const rollCloud = smoothRange(9, 15, gustFrontMS) * (col.nightChillK > 1.2 || col.inversionJumpK > 3 ? 1 - shelfCloud : 0);
    const mammatus = anvilShare * smoothRange(0.65, 0.35, belowAnvilRh) * smoothRange(500, 1600, col.lift.capeJKg);
    const wallCloud = rotation * smoothRange(1600 * depthScale, 800 * depthScale, lclM);
    const funnelCloud = wallCloud * smoothRange(1500, 2600, col.lift.capeJKg) * smoothRange(16, 28, shear6kmMS);
    const pileusCap = smoothRange(0.7, 0.92, readProfile(col.heightsM, col.relativeHumidity, lclM + 0.55 * (topM - lclM))) * smoothRange(8, 20, updraughtMS);
    const rho0 = col.pressurePa[0]! / (specificGasConstant(world) * Math.max(col.temperatureK[0]!, 30));
    const qsBase = saturationMixingRatio(world, col.lift.baseTemperatureK, readProfile(col.heightsM, col.pressurePa, lclM));
    const stormRain = Math.min(180, 14 * stormIntensity * Math.log(1 + col.lift.capeJKg / 300) * clampValue((qsBase / 0.012) * (rho0 / 1.2), 0, 6));
    const hailIndex = smoothRange(18, 34, updraughtMS) * smoothRange(5200 * depthScale, 2800 * depthScale, col.lift.freezingLevelM);
    // source: Price & Rind (1992) fifth-power convective cloud-top lightning scaling; whole-weather kinds.rs
    const flashRatePerKm2H = 2.0 * stormIntensity * (updraughtMS / 20) ** 2 * anvilShare;
    const partialStorm: Omit<StormCloud, 'kindName'> = {
      intensity: stormIntensity,
      baseM: lclM,
      topM,
      coreHalfWidthM: clampValue(0.24 * (topM - lclM), 800, 4200),
      updraughtMS,
      shear6kmMS,
      rotation,
      gustFrontMS,
      shelfCloud,
      rollCloud,
      mammatus,
      wallCloud,
      funnelCloud,
      pileusCap,
      anvilShare,
      anvilReachM: anvilWind * 1900 + 8000,
      rainRateMmH: stormRain,
      hailIndex,
      flashRatePerKm2H,
    };
    storm = { ...partialStorm, kindName: classifyStormName(partialStorm) };
  }

  let frontalRainMmH = 0;
  if (col.frontalLift > 0.03) {
    const baseM = col.frontalBaseM;
    const topM = Math.max(col.frontalTopM, baseM + 400);
    const frontalSheet = buildMoistureLayer(world, col, 0.80 + 0.25 * col.frontalLift, baseM, topM, 1.0, 'front', depthScale);
    sheets.push(frontalSheet);
    const thickM = topM - baseM;
    const vapourScale = clampValue(vapourLoadRelative(world, col, 1500 * depthScale), 0, 5);
    frontalRainMmH = 4.5 * col.frontalLift
      * smoothRange(2400 * depthScale, 6000 * depthScale, thickM)
      * smoothRange(3400 * depthScale, 1000 * depthScale, baseM)
      * Math.min(Math.sqrt(vapourScale), vapourScale * 4)
      * smoothRange(0.002, 0.05, vapourScale);
    if (frontalRainMmH > 0.1) {
      const scudPartial: Omit<CloudLayer, 'kindName'> = {
        baseM: 220 * depthScale,
        topM: 420 * depthScale,
        cover: 0.45 * smoothRange(0.1, 1.5, frontalRainMmH),
        extinctionPerKm: 14,
        iceShare: 0,
        cellWidthM: 700,
        lumpiness: 0.6,
        rolls: 0.2,
        turrets: 0,
        fray: 1,
        virgaDepthM: 0,
        holes: 0,
        billowHeightM: 0,
        cavumPits: 0,
        driftEastMS: col.windEastMS[0]!,
        driftNorthMS: col.windNorthMS[0]!,
        cause: 'rain-scud',
      };
      sheets.push({ ...scudPartial, kindName: classifySheetName(scudPartial, depthScale) });
    }
  }

  if (smoothRange(0.76, 1.05, col.midMoisture) > 0.03 && col.midBaseM > col.mixedDepthM + 200) {
    sheets.push(buildMoistureLayer(world, col, col.midMoisture, col.midBaseM, col.midBaseM + col.midDepthM, 0.25, 'mid-moisture', depthScale));
  }
  const highCoverTarget = clamp01(0.55 * smoothRange(0.72, 1.04, col.highMoisture) + 0.45 * climate.meanHighCover * (1 + 0.4 * col.frontalLift - 0.35 * col.anticycloneCalm));
  if (highCoverTarget > 0.03) {
    const highSheet = buildMoistureLayer(world, col, lerpValue(0.76, 1.05, highCoverTarget), col.highBaseM, col.highBaseM + col.highDepthM, 0.35, 'high-ice', depthScale);
    sheets.push({ ...highSheet, cover: highCoverTarget });
  }

  if (col.ridgeWaveAmpM > 120 && climate.ridgeHeightM > 200) {
    const waveBaseM = climate.ridgeHeightM * 0.95 + 400 * depthScale;
    const waveRh = readProfile(col.heightsM, col.relativeHumidity, waveBaseM);
    if (waveRh > 0.62) {
      const waveT = readProfile(col.heightsM, col.temperatureK, waveBaseM);
      const waveIce = smoothRange(-30, -40, waveT - world.vapour.triplePointK);
      const wavePartial: Omit<CloudLayer, 'kindName'> = {
        baseM: waveBaseM,
        topM: waveBaseM + 550 * depthScale,
        cover: smoothRange(0.62, 0.88, waveRh),
        extinctionPerKm: lerpValue(14, 3, waveIce),
        iceShare: waveIce,
        cellWidthM: col.ridgeWavelengthM,
        lumpiness: 0.1,
        rolls: 0.8,
        turrets: 0,
        fray: 0.15,
        virgaDepthM: 0,
        holes: 0,
        billowHeightM: 0,
        cavumPits: 0,
        driftEastMS: 0,
        driftNorthMS: 0,
        cause: 'orographic-wave',
      };
      sheets.push({ ...wavePartial, kindName: classifySheetName(wavePartial, depthScale) });
    }
  }

  // source: moisture conservation over annual cycle; climate precipitationMYr * 1000 / 8766 = mean mm/h
  const climateMeanMmH = (climate.precipitationMYr * 1000) / 8766;
  let rawRateMmH = 0;
  let precipBaseM = lclM;
  let showeriness = 0.2;
  let initialKind: PrecipitationKind = 'none';

  if (storm.intensity > 0.15) {
    // source: convective storm shower cell areal fraction ~0.04 (whole-weather census.rs)
    rawRateMmH = storm.rainRateMmH * 0.04;
    precipBaseM = storm.baseM;
    showeriness = 1;
    initialKind = storm.hailIndex > 0.5 ? 'hail' : 'rain';
  } else if (frontalRainMmH > 0.04) {
    rawRateMmH = frontalRainMmH;
    precipBaseM = col.frontalBaseM;
    showeriness = 0.15;
    initialKind = 'rain';
  } else if (heaps.cover > 0.08 && heaps.depthM > 2400 * depthScale) {
    rawRateMmH = 0.25 * (heaps.depthM / (1000 * depthScale) - 2.2);
    precipBaseM = heaps.baseM;
    showeriness = 0.85;
    initialKind = 'rain';
  } else if (deckCover > 0.62) {
    rawRateMmH = 0.25 * smoothRange(0.62, 0.94, deckCover);
    precipBaseM = sheetBaseM;
    showeriness = 0.25;
    initialKind = 'drizzle';
  }

  const synopticActivity = clampValue(
    2.6 * col.frontalLift + 3.2 * storm.intensity + 1.8 * col.tropicalWetness + 0.8 * Math.max(0, col.midMoisture - 0.72),
    0,
    6,
  );
  const intermittentFactor = Math.max(0, synopticActivity - 0.14) * 1.35;
  const reachingMmH = rainShare * climateMeanMmH * (0.25 * Math.min(rawRateMmH / EARTH_RAIN_MMH, 8) + 0.75 * intermittentFactor);
  if (reachingMmH > 0.025 && initialKind === 'none') {
    initialKind = reachingMmH < 0.35 ? 'drizzle' : 'rain';
    precipBaseM = Math.min(lclM, col.frontalBaseM, 2500 * depthScale);
  }

  const subCloudRh = readProfile(col.heightsM, col.relativeHumidity, 0.4 * Math.min(precipBaseM, 4000));
  const evapShare = reachingMmH > 0.02
    ? clamp01((1.4 * (1 - subCloudRh) * (precipBaseM / (1000 * depthScale))) / Math.max(reachingMmH, 0.05) ** 0.42)
    : 1;
  const groundRateMmH = evapShare < ALL_LOST ? reachingMmH : 0;
  const cloudBaseRateMmH = reachingMmH / (1 - Math.min(evapShare, ALL_LOST));
  const virga = cloudBaseRateMmH > 0.05 && groundRateMmH < 0.02;

  let precipKind: PrecipitationKind = groundRateMmH > 0.02 ? initialKind : 'none';
  if (precipKind !== 'none' && precipKind !== 'hail') {
    const freezeK = world.vapour.triplePointK;
    let meltDegKm = 0;
    let refreezeDegKm = 0;
    for (let k = 1; k < col.heightsM.length; k++) {
      if (col.heightsM[k]! > precipBaseM) break;
      const dzKm = (col.heightsM[k]! - col.heightsM[k - 1]!) / 1000;
      const dT = col.temperatureK[k]! - freezeK;
      if (dT > 0) meltDegKm += dT * dzKm;
      else refreezeDegKm -= dT * dzKm;
    }
    const startsAsIce = readProfile(col.heightsM, col.temperatureK, precipBaseM + 800 * depthScale) < freezeK - 6;
    const sfcAboveFreeze = col.surfaceTemperatureK - freezeK;
    if (!startsAsIce) {
      precipKind = sfcAboveFreeze < -0.3 ? 'freezing-rain' : initialKind;
    } else if (meltDegKm < 0.35 && sfcAboveFreeze < 1.4) {
      precipKind = 'snow';
    } else if (sfcAboveFreeze > 0) {
      precipKind = meltDegKm < 0.9 ? 'sleet' : initialKind;
    } else {
      precipKind = refreezeDegKm > 0.9 ? 'sleet' : 'freezing-rain';
    }
  }

  const sfcSatRatio = col.mixingRatio[0]! / Math.max(saturationMixingRatio(world, col.surfaceTemperatureK, col.pressurePa[0]!), 1e-12);
  const stillAir = smoothRange(6.5, 2.0, col.surfaceWindMS);
  const nightFog = smoothRange(0.97, 1.04, sfcSatRatio) * stillAir * smoothRange(0.8, 3.0, col.nightChillK);
  const seaFog = col.seaAirDiffK < -1.2
    ? smoothRange(0.95, 1.05, col.mixingRatio[0]! / Math.max(saturationMixingRatio(world, col.surfaceTemperatureK + 0.45 * col.seaAirDiffK, col.pressurePa[0]!), 1e-12))
      * smoothRange(14, 8, col.surfaceWindMS) * smoothRange(1.5, 4, col.surfaceWindMS)
    : 0;
  const steamFog = col.seaAirDiffK > 9 ? smoothRange(9, 18, col.seaAirDiffK) * smoothRange(12, 4, col.surfaceWindMS) : 0;
  const upslopeFog = climate.upwindSlope > 0.08 && lclM < climate.ridgeHeightM + 200
    ? smoothRange(0.08, 0.25, climate.upwindSlope) * smoothRange(0.82, 0.98, col.relativeHumidity[0]!)
    : 0;
  const fogPeak = Math.max(nightFog, seaFog, steamFog, upslopeFog);
  let fog: FogState = { depthM: 0, extinctionPerKm: 0, cause: 'none', intensity: 0, iceShare: 0 };
  if (fogPeak > 0.04) {
    const iceShare = smoothRange(-14, -30, col.surfaceTemperatureK - world.vapour.triplePointK);
    const fogCause: FogCause = iceShare > 0.5
      ? 'ice'
      : steamFog >= fogPeak
        ? 'steam'
        : seaFog >= fogPeak
          ? 'advection-sea'
          : upslopeFog >= fogPeak
            ? 'upslope'
            : 'radiation';
    fog = {
      depthM: fogCause === 'advection-sea' ? 320 * depthScale : fogCause === 'steam' ? 35 : 25 + 0.75 * col.coldPoolDepthM,
      extinctionPerKm: lerpValue(30, 8, iceShare) * fogPeak,
      cause: fogCause,
      intensity: fogPeak,
      iceShare,
    };
  }

  const earthLike = world.vapour.name === 'water' && world.meanTemperatureK > 275 && world.meanTemperatureK < 310;
  const upper: UpperClouds = earthLike
    ? {
      nacreousStrength: smoothRange(52, 66, col.absLatDeg) * smoothRange(0.55, 0.95, -col.seasonSummer) * smoothRange(300, 900, col.ridgeWaveAmpM),
      noctilucentStrength: smoothRange(0.62, 0.95, col.seasonSummer) * smoothRange(48, 58, col.absLatDeg) * smoothRange(-5.5, -7.5, col.solarElevationDeg) * smoothRange(-17, -14, col.solarElevationDeg),
    }
    : { nacreousStrength: 0, noctilucentStrength: 0 };

  const rhoSfc = col.pressurePa[0]! / (specificGasConstant(world) * Math.max(col.temperatureK[0]!, 30));
  // source: Kok (2010) saltation threshold wind scaling with air density and gravity
  const thresholdWindMS = 9.5 * Math.min(3, Math.max(1e-4, world.surfacePressurePa / 101325) ** -0.5) * Math.max(0.35, Math.sqrt(world.gravityMS2 / 9.81));
  const convectSpeed = Math.max(0, (world.gravityMS2 / Math.max(col.temperatureK[0]!, 30)) * (Math.max(0, col.sensibleHeatFluxWM2) / (rhoSfc * world.heatCapacityJKgK)) * col.mixedDepthM) ** (1 / 3);
  const dryGround = smoothRange(0.35, 0.08, climate.seaShare + 0.4 * climate.relativeHumidity) * Math.max(world.dustSupply, 0.7 * smoothRange(0.25, 0.05, climate.relativeHumidity));
  const localDust = dryGround * smoothRange(0.75 * thresholdWindMS, 1.75 * thresholdWindMS, col.surfaceWindMS + 0.85 * Math.max(0, convectSpeed - 1.5));
  const dustOpticalDepth = clampValue(localDust + 1.4 * col.dustStormBoost * Math.max(world.dustSupply, 0.35), 0, 5);
  const haboobWall = Math.sqrt(dryGround) * smoothRange(10, 20, storm.gustFrontMS);
  const devils = dryGround * smoothRange(160, 310, col.sensibleHeatFluxWM2) * smoothRange(0.55 * thresholdWindMS, 0.2 * thresholdWindMS, col.surfaceWindMS);
  const dust: DustState = {
    opticalDepth: dustOpticalDepth,
    haboobWall,
    devils,
    stormActive: col.dustStormBoost > 0.2 || dustOpticalDepth > 0.35,
  };

  const coolSurface = col.nightChillK > 0.8
    ? smoothRange(0, 3, col.dewPointK - (col.groundTemperatureK - 1.6)) * smoothRange(7, 2, col.surfaceWindMS)
    : 0;
  const dewIntensity = col.groundTemperatureK >= world.vapour.triplePointK ? coolSurface : 0;
  const frostIntensity = col.groundTemperatureK < world.vapour.triplePointK ? coolSurface : 0;

  const contrailAlt = 0.92 * col.tropopauseM;
  const contrailT = readProfile(col.heightsM, col.temperatureK, contrailAlt);
  const contrailIceRh = readProfile(col.heightsM, col.relativeHumidity, contrailAlt)
    * (saturationVapourPressurePa(world.vapour, contrailT) / Math.max(iceSaturationVapourPressurePa(world.vapour, contrailT), 1e-12));
  // source: Schmidt-Appleman contrail formation criterion T < T_freeze - 39 K
  const contrailPersistence = contrailT < world.vapour.triplePointK - 39 ? 0.02 + smoothRange(0.93, 1.12, contrailIceRh) : 0;

  // source: Koschmieder visibility law V = 3.912 / extinction (km)
  const sfcRh = Math.min(col.relativeHumidity[0]!, 0.97);
  const extSurfaceKm = 0.045 * (1 - sfcRh) ** -0.6 + 0.02 + 6 * dustOpticalDepth + fog.extinctionPerKm + 0.12 * groundRateMmH;
  const visibilityM = clampValue((3912 / Math.max(extSurfaceKm, 0.015)), 40, 260000);

  let clearLow = (1 - heaps.cover) * (1 - 0.85 * storm.intensity);
  let clearMid = 1 - 0.7 * storm.intensity;
  let clearHigh = 1 - 0.8 * storm.intensity * storm.anvilShare;
  for (let i = 0; i < sheets.length; i++) {
    const s = sheets[i]!;
    const baseKm = s.baseM / (1000 * depthScale);
    if (s.iceShare > 0.55 || baseKm > 5.5) clearHigh *= 1 - s.cover;
    else if (baseKm > 2.0) clearMid *= 1 - s.cover;
    else clearLow *= 1 - s.cover;
  }
  const cloudCoverLow = clamp01(1 - clearLow);
  const cloudCoverMid = clamp01(1 - clearMid);
  const cloudCoverHigh = clamp01(1 - clearHigh);
  const cloudCoverTotal = clamp01(1 - clearLow * clearMid * clearHigh);

  let dominantCloudKind = 'Clear';
  if (storm.intensity > 0.25) {
    dominantCloudKind = storm.kindName;
  } else {
    let bestScore = 0.04;
    for (const s of sheets) {
      const score = s.cover * (s.cause === 'front' ? 1.25 : 1);
      if (score > bestScore) {
        bestScore = score;
        dominantCloudKind = s.kindName;
      }
    }
    if (heaps.cover > bestScore) {
      dominantCloudKind = heaps.kindName;
    }
  }

  for (const s of sheets) {
    if (s.cover > 0.12) activePhenomena.push(s.kindName);
    if (s.cavumPits > 0.4) activePhenomena.push('Cavum');
  }
  if (heaps.cover > 0.05 && storm.intensity < 0.3) activePhenomena.push(heaps.kindName);
  if (storm.intensity > 0.25) {
    activePhenomena.push(storm.kindName);
    if (storm.rollCloud > 0.5) activePhenomena.push('Volutus');
  }
  if (fog.intensity > 0.15) activePhenomena.push(`Fog: ${fog.cause}`);
  if (upper.nacreousStrength > 0.4) activePhenomena.push('Nacreous');
  if (upper.noctilucentStrength > 0.4) activePhenomena.push('Noctilucent');
  if (dust.stormActive) activePhenomena.push('Dust storm');
  if (dust.haboobWall > 0.4) activePhenomena.push('Dust wall');
  if (dust.devils > 0.4) activePhenomena.push('Dust devils');
  if (virga) activePhenomena.push('Virga');
  if (precipKind !== 'none') activePhenomena.push(`Precipitation: ${precipKind}`);

  return {
    sheets,
    heaps,
    storm,
    precipitation: {
      kind: precipKind,
      cloudBaseRateMmH,
      groundRateMmH,
      cloudBaseM: precipBaseM,
      showeriness,
      virga,
    },
    fog,
    upper,
    dust,
    visibilityM,
    dewIntensity,
    frostIntensity,
    contrailPersistence,
    cloudCoverLow,
    cloudCoverMid,
    cloudCoverHigh,
    cloudCoverTotal,
    dominantCloudKind,
    activePhenomena,
  };
}
