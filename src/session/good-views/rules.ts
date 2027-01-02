import type { Bands } from '../../core/physics/light/emission/bands';
import { EYE_WAVELENGTHS_UM } from '../../core/physics/light/filters/cones';
import { DAY } from '../../universe/systems/record';
import type { LensKind, RareEventKind } from './gives';

// source: ISO 1007 35mm full-frame gate height of 24 mm.
export const FULL_FRAME_HEIGHT_MM = 24;

export interface LensSpec {
  readonly focalLengthMm: number;
  readonly kind: LensKind;
  readonly fovYDeg: number;
}

const fovYForFocalMm = (focalLengthMm: number): number =>
  (2 * Math.atan(FULL_FRAME_HEIGHT_MM / (2 * focalLengthMm)) * 180) / Math.PI;

// source: standard 35mm photographic prime focal lengths mapped to ISO 1007 vertical FOV.
export const LENS_TABLE: readonly LensSpec[] = ([
  [16, 'wide'],
  [24, 'wide'],
  [28, 'wide'],
  [35, 'normal'],
  [50, 'normal'],
  [85, 'medium'],
  [135, 'telephoto'],
  [200, 'telephoto'],
] as const).map(([focalLengthMm, kind]) => ({
  focalLengthMm,
  kind,
  fovYDeg: Math.round(fovYForFocalMm(focalLengthMm) * 1000) / 1000,
}));

// source: OURS, balanced weights across shape, depth, light and rare events, calibrated on crags and seeded worlds.
export const VIEW_WEIGHTS = {
  shape: 0.30,
  depth: 0.28,
  light: 0.28,
  rare: 0.14,
  likedThreshold: 0.55,
} as const;

// source: OURS, framing fill bounds and preferred vertical subject fill ratio for landscape composition.
export const FRAMING_RULES = {
  targetSubjectFill: 0.56,
  minGoodFill: 0.16,
  maxGoodFill: 0.96,
  skyEventMinFovDeg: 46,
  minStandHeightM: 0.5,
  defaultEyeHeightM: 1.7,
} as const;

// source: OURS, solar elevation and symmetric cross-light angle brackets in degrees around 90 deg side-light.
export const LIGHT_RULES = {
  nightLimitDeg: -6,
  goldenLowDeg: 1,
  goldenHighDeg: 16,
  rakingHighDeg: 44,
  noonFlatDeg: 72,
  crossIdealLowDeg: 38,
  crossIdealHighDeg: 142,
  crossPeakDeg: 90,
  minVisibleTransmission: 0.12,
  idealMinTransmission: 0.42,
  idealMaxTransmission: 0.96,
  minClearDirectShare: 0.25,
} as const;

// source: OURS, relief, slope and depth scale brackets in metres and sine of slope angle.
export const GEOMETRY_RULES = {
  reliefLowM: 12,
  reliefHighM: 850,
  slopeLowSin: 0.08,
  slopeHighSin: 0.72,
  slopeContrastLow: 0.05,
  slopeContrastHigh: 0.52,
  incisionLowM: 10,
  incisionHighM: 220,
  minDistanceDecades: 0.45,
  idealDistanceDecades: 2.35,
  minAngularSpanRad: 0.03,
  idealAngularSpanRad: 0.34,
  minClearanceShare: 0.25,
  visibilityClearFactor: 0.8,
} as const;

export interface EventDescriptor {
  readonly kind: RareEventKind;
  readonly label: string;
  readonly weight: number;
}

// source: OURS, declarative catalogue of physical rare-event weights and plain labels.
export const EVENT_CATALOGUE: Readonly<Record<RareEventKind, EventDescriptor>> = {
  eclipse: { kind: 'eclipse', label: 'Eclipse shadow', weight: 0.95 },
  'double-sun': { kind: 'double-sun', label: 'Two suns aloft', weight: 0.80 },
  'giant-in-sky': { kind: 'giant-in-sky', label: 'Large world in sky', weight: 0.78 },
  'golden-hour': { kind: 'golden-hour', label: 'Golden hour light', weight: 0.62 },
  'raking-light': { kind: 'raking-light', label: 'Raking cross-light', weight: 0.58 },
  lightning: { kind: 'lightning', label: 'Active lightning', weight: 0.90 },
  'storm-front': { kind: 'storm-front', label: 'Approaching storm front', weight: 0.72 },
  'lenticular-cloud': { kind: 'lenticular-cloud', label: 'Mountain wave clouds', weight: 0.76 },
  'valley-fog': { kind: 'valley-fog', label: 'Low valley mist', weight: 0.68 },
  'rainbow-light': { kind: 'rainbow-light', label: 'Sunlit rain bow', weight: 0.82 },
  'upper-clouds': { kind: 'upper-clouds', label: 'Twilight upper clouds', weight: 0.84 },
  'dust-wall': { kind: 'dust-wall', label: 'Advancing dust wall', weight: 0.75 },
  'water-mirror': { kind: 'water-mirror', label: 'Clear reflective water', weight: 0.62 },
  'breaking-surf': { kind: 'breaking-surf', label: 'Heavy coastal surf', weight: 0.64 },
  'rapids-falls': { kind: 'rapids-falls', label: 'Incised rapids or falls', weight: 0.66 },
  'ice-edge': { kind: 'ice-edge', label: 'Ice edge meeting water', weight: 0.64 },
  'rock-passage': { kind: 'rock-passage', label: 'Natural rock arch or cave', weight: 0.78 },
  'young-world': { kind: 'young-world', label: 'Young active world', weight: 0.50 },
  'dying-star': { kind: 'dying-star', label: 'Evolved host star', weight: 0.65 },
};

// source: core/physics/light/filters/cones.ts human L, M, S cone centroids.
export const VISIBLE_VIEW_BANDS: Bands = {
  z: 0,
  channels: EYE_WAVELENGTHS_UM.map(um => [[um, 1]]),
};

export const DEFAULT_DAY_S = DAY;
