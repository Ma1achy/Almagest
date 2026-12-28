import type { Settings as UniverseSettings } from '../../universe/common';
import type { CameraState } from '../../core/camera/state';
import type { Torch } from '../../core/light/torch';
import type { Element } from './physics/abundances';
import type { BandColour } from './spectrum/band-colours';
import type { ImaxId } from '../../../data/devices/imax';
import type catalogue from '../../../data/parts/catalogue.json';
import type instant from '../../../data/parts/instant.json';
import type {
  ArtefactOverlayMode,
  CameraPresetSelectionId,
  DiffractionSpikeMode,
  ModeATelescopeOpticsId,
  ProceduralGalaxyParams,
  ShaderDebugMode,
  StrongLensMode,
  SurveyPresetId,
  ViewSurveyModeId,
} from './types';

export type LookId = 'signature' | 'eye' | 'gallery' | 'night' | 'bench' | 'world';
export type DarkRange = 'galaxy' | 'sky' | 'web';
export type DarkPlace = 'field' | 'cluster' | 'collision';
export interface DarkObs {
  darkMatter?: boolean;
  darkMatterMix?: number;
  darkMatterRange?: DarkRange;
  darkMatterQuantity?: 'column' | 'squared' | 'contrast';
  darkMatterClumps?: boolean;
  darkMatterGas?: boolean;
  darkMatterPlace?: DarkPlace;
  darkMatterLegend?: boolean;
  darkMatterExposure?: boolean;
}

export type NumberPhase = 'all' | 'molecular' | 'atomic' | 'cold' | 'warm';
export type NumberElement = 'H' | Element;
export type NumberId = 'gas' | 'element' | 'abundance' | 'metallicity' | 'density' | 'temperature' | 'ionised' | 'dust' | 'stars' | 'mass' | 'starAge' | 'starMetals';
export type NumberRgb = [number, number, number];
export interface NumberPart { of: NumberId; element?: NumberElement; phase?: NumberPhase; low?: number; high?: number; colour?: NumberRgb }
export type NumberRamp = 'embers' | 'sea' | 'violet' | 'grey' | 'rainbow' | 'two-sided';
export interface NumbersObs {
  numbers?: NumberId | 'mix';
  numbersElement?: NumberElement;
  numbersPhase?: NumberPhase;
  numbersForm?: 'all' | 'gas' | 'dust';
  numbersMix?: NumberPart[];
  numbersRamp?: NumberRamp;
  numbersLow?: number;
  numbersHigh?: number;
  numbersLight?: number;
  numbersLegend?: boolean;
  numbersDetail?: number;
}

export interface FirstLightObs {
  firstLight?: boolean;
  firstLightGain?: number;
  firstLightToGo?: number;
  firstLightMatched?: number;
  firstLightSheet?: 'camera' | 'oval';
  firstLightLimit?: number;
  firstLightPolarised?: boolean;
  firstLightCluster?: boolean;
  firstLightPatch?: boolean;
  firstLightSeed?: number;
  firstLightMotion?: boolean;
  firstLightQuality?: 'reference' | 'default' | 'cheap';
}

export type LitName = 'bubble' | 'first-star' | 'first-stars' | 'first-explosion' | 'quasar';
export type YoungName =
  | 'clumpy-disc' | 'thick-disc' | 'dusty-giant' | 'compact-starburst' | 'blue-dwarf'
  | 'age-0.45' | 'age-0.75' | 'age-1.2' | 'age-1.8' | 'age-2.6' | 'age-3.8' | 'age-5.5' | 'age-8' | 'age-10.8' | 'age-13.7';
export interface WebObs {
  web?: 'picture' | 'here' | 'flight' | 'deep-field' | 'one-galaxy' | 'by-eye' | 'by-camera' | LitName | YoungName;
  webRedshift?: number;
  webGone?: number;
  webMoment?: number;
  webAge?: number;
  webGrow?: number;
}

export type NightKind = 'goggles' | 'camcorder';
export interface NightObs {
  night?: { kind: NightKind; white?: true; lamp?: true };
}
export type SenseId = 'sound' | 'laser' | 'heat' | 'night';
export interface SenseObs extends NightObs {
  sense?: SenseId;
  senseAt?: number;
  senseCold?: number;
  senseWarm?: number;
  senseLegend?: boolean;
}

export type FilmId = ImaxId | 'cinestill_print' | 'portra_lab' | 'ektar_lab' | 'turquoise_lab' | 'purple_lab' | 'metropolis_lab'
  | 'prime1000' | 'portra' | 'ektar' | 'trix' | 'cinestill' | 'instant' | keyof typeof catalogue | keyof typeof instant.stocks
  | `rig:${string}`;
export type Defect = 'roller' | 'gaps' | 'pressure' | 'blob' | 'streak' | 'bubbles' | 'crystals' | 'mottle';

export type ModeId = 'ink' | 'chalk' | 'observer' | 'white-ink' | 'pencil' | 'graphite' | 'oil' | 'watercolour' | 'wash';
export interface DrawnObs<Page = unknown> {
  mode: ModeId;
  sketch?: 'arms' | 'whole' | 'envelope';
  crossing?: 'trail' | 'cosmic' | 'ghost';
  field?: number;
  page?: Page;
  scene?: string;
  pen?: number;
  colour?: boolean;
  slip?: boolean;
  own?: number;
  wobble?: number;
  dots?: 'light' | 'first';
  lines?: 'grown' | 'scans';
  only?: 'pencil' | 'colour';
}

export interface WorldMapObs { id: string; over?: string[]; at?: number }
export interface ObsState extends UniverseSettings, DarkObs, NumbersObs, FirstLightObs, WebObs, SenseObs {
  worldMap?: WorldMapObs;
  surveyPreset: SurveyPresetId;
  bandIds: [string, string, string];
  bandPalette?: BandColour[];
  bandWavelengthsUm: [number, number, number];
  bandWidths?: [number | null, number | null, number | null];
  bandWhiteK?: number;
  bandTint?: [number, number, number];
  bandLabels: [string, string, string];
  distanceMpc: number;
  redshiftZ: number;
  enableDust: boolean;
  presentMode: 0 | 1 | 2;
  viewSurveyMode?: ViewSurveyModeId;
  telescopeOptics?: ModeATelescopeOpticsId;
  provenanceFilter: -1 | 0 | 1 | 2;
  dustShafts?: number;
  displayGainMult?: number;
  exposeForGalaxy?: boolean;
  lookChosen?: boolean;
  ownCamera?: string;
  exposureGlide?: boolean;
  meterByArea?: boolean;
  farWings?: boolean;
  hazeShadows?: boolean;
  litExposure?: boolean;
  litFilm?: boolean;
  halphaNarrowbandWeight?: number;
  shaderDebugMode?: ShaderDebugMode;
  enableDeepField?: boolean;
  skyBudgetBytes?: number;
  skyBudgetMs?: number;
  universeSeed?: number;
  universeAt?: string;
  farSky?: boolean;
  enableForegroundStars?: boolean;
  spikeMode?: DiffractionSpikeMode;
  enableLensing?: boolean;
  einsteinRadius?: number;
  lensAxisRatioQ?: number;
  lensCoreRadius?: number;
  lensPaDeg?: number;
  shearGamma?: number;
  shearPhiDeg?: number;
  enableLensedSource?: boolean;
  sourceOffsetX?: number;
  sourceOffsetY?: number;
  sourceScale?: number;
  sourceRedshiftZ?: number;
  lensMode?: StrongLensMode;
  lensedDrawing?: boolean;
  lensLock?: boolean;
  cirrusStrength?: number;
  artefactMode?: ArtefactOverlayMode;
  ccdBleed?: number;
  pressProcessing?: boolean;
  pressShoulder?: number;
  pressDetail?: number;
  pressSaturation?: number;
  luptonQ?: number;
  volumetricScattering?: number;
  multiScatterBoost?: number;
  filmDevice?: FilmId | 'telescope';
  directRadiance?: boolean;
  surveyReplay?: boolean;
  surveyStretch?: boolean;
  exposureProgram?: 'Auto' | 'P' | 'Av' | 'Tv' | 'M';
  flash?: 'auto' | 'on' | 'slow';
  torch?: Torch;
  iso?: number;
  filmProgram?: 'Av' | 'Tv' | 'P' | 'Auto';
  filmIndex?: number;
  filmSeconds?: number;
  filmAperture?: number;
  filmAutomatic?: boolean;
  filmTracking?: boolean;
  filmHandHeld?: boolean;
  filmCrop?: number;
  filmSkyMag?: number;
  filmTemperatureC?: number;
  filmDevelopmentMin?: number;
  filmLeak?: number;
  filmLeakStyle?: string;
  filmAgeYears?: number;
  filmStorageC?: number;
  filmDefects?: Partial<Record<Defect, number>>;
  filmPullSpeed?: number;
  filmShield?: number;
  filmPocket?: boolean;
  filmSpread?: number;
  filmPresentation?: 'image' | 'print' | 'table';
  filmFrameEdition?: string;
  filmDoseMRPerYear?: number;
  filmDust?: number;
  filmHair?: number;
  filmScratches?: number;
  filmLightPiping?: number;
  filmBackingFog?: number;
  filmPressureMarks?: number;
  filmFrameNumber?: number;
  filmExposureIndex?: number;
  filmGrainPerExposure?: boolean;
  rotatorDeg?: number;
  pulseFuv?: number;
  pulseNuv?: number;
  cameraPreset?: CameraPresetSelectionId;
  apertureDiameterM?: number;
  unlockOptics?: boolean;
  zoomLens?: boolean;
  focalLengthM?: number;
  exposureTimeSec?: number;
  gainEPerAdu?: number;
  stackCount?: number;
  fullWellElectrons?: number;
  readNoiseElectrons?: number;
  skyMagArcsec2?: number;
  observerLocation?: 'auto' | 'earth' | 'in_situ';
  eclipticLatitudeDeg?: number;
  freezeDetectorNoise?: boolean;
  detectorFrame?: number;
  enableSaturationBleed?: boolean;
  displayGamut?: 'srgb' | 'display-p3';
  look?: LookId;
  whiteBalance?: 'auto' | 'sunlight' | 'starlight' | 'kelvin';
  whiteKelvin?: number;
  drawn?: DrawnObs;
  overlays?: ('DarkMatter' | 'Numbers' | 'WorldMap' | 'Senses' | 'Drawing')[];
  showAtRest?: boolean;
  tonemapMode?: 'cinematic_asinh' | 'lupton_asinh' | 'filmic_aces';
  autoExposure?: boolean;
  meteringMode?: 'matrix' | 'centre' | 'spot' | 'highlight';
  preferHdrDisplay?: boolean;
  displayHeadroom?: number;
  motionBlurStrength?: number;
}

export interface PersistentGalaxyState {
  whole?: 1;
  version:
    | 'galaxy-jepa-s0-v2'
    | 'galaxy-jepa-s0-v3'
    | 'galaxy-jepa-s0-v4'
    | 'galaxy-jepa-s0-v5';
  params: ProceduralGalaxyParams;
  camera: CameraState;
  obs: ObsState;
}
