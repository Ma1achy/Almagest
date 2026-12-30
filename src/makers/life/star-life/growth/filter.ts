import { Table } from '../../../../core/memory/table';
import { phase, rate, type Moment } from '../../../../universe/time/clock';
import { ASTROPHAGE_CELL, PHYSICS, planckRadiance } from '../constants';
import { LUMP_MEAN, LUMPS } from '../flight/arc';
import { POINTS } from './strand';
import type { Vec3 } from './surface-noise';

export interface LineFilter {
  readonly id: string;
  readonly name: string;
  readonly at: number;
  readonly wide: number;
  readonly lineOnly: boolean;
  readonly offBandOffsetM: number;
  readonly core: number;
  readonly hue: {
    readonly thin: readonly [greenOverRed: number, blueOverRed: number];
    readonly thick: readonly [greenOverRed: number, blueOverRed: number];
    readonly from: number;
  };
  readonly rest: Vec3;
  readonly glow: number;
  readonly exposure: number;
  readonly grain: number;
  readonly key: number;
  readonly share: number;
  readonly heat: number;
  readonly blurs: readonly (readonly [pixelsAt1280: number, weight: number])[];
  readonly glare: number;
}

// source: cloud/star-life, petrova.ts: the approved pink-red look, number for number; the wavelength is the owner's 25.984 um
export const PETROVA_FILTER: LineFilter = {
  id: 'petrova',
  name: 'Petrova line',
  at: PHYSICS.petrovaWavelengthM,
  wide: 0.5e-6,
  lineOnly: false,
  offBandOffsetM: 0.65e-6,
  core: 0.40,
  hue: { thin: [0.010, 0.085], thick: [0.018, 0.138], from: 0.22 },
  rest: [0.030, 0.040, 0.062],
  glow: 0.62,
  exposure: 1.5,
  grain: 0.004,
  key: 0.55,
  share: 0.015,
  heat: 0.35,
  blurs: [[4, 0.30], [14, 0.26], [42, 0.22], [120, 0.16]],
  glare: 0.8,
};

export const CLOTH_LOOK = {
  within: {
    key: 1.05,
    behind: 0.85,
    ground: 0.028,
    floor: 0.03,
    cloud: [[60, 0.132], [170, 0.108]] as const,
  },
  key: 1.6,
  share: 0.03,
  most: 14,
  floor: 0.10,
  toe: 0.35,
  glow: 0.5,
  exposure: 1.25,
  blurs: [[4, 0.34], [13, 0.28], [38, 0.22], [110, 0.16]] as const,
} as const;

export const CLOTHS_FROM = [30, 90] as const;
export const UNIT_K = 5000;
export const HIGH_CHROMOSPHERE_SHARE = 0.87;
export const QUARRY_CLEAN_CLOUD_K = 235;

export const inFilter = (kelvin: number, filter: LineFilter = PETROVA_FILTER): number =>
  planckRadiance(filter.at, kelvin) / planckRadiance(filter.at, UNIT_K);

// source: narrowband continuum subtraction: measures thermal continuum at at - offBandOffsetM and at + offBandOffsetM and subtracts linear interpolate at filter center, isolating emission line flux.
export function subtractOffBandContinuum(
  onBandTotalWm2Sr: number,
  continuumTemperatureK: number,
  continuumFilling01: number,
  filter: LineFilter = PETROVA_FILTER,
): number {
  const filled = Math.min(1, Math.max(0, continuumFilling01));
  if (!filter.lineOnly || !(continuumTemperatureK > 0) || !(filled > 0)) return onBandTotalWm2Sr;
  const blueSide = planckRadiance(filter.at - filter.offBandOffsetM, continuumTemperatureK);
  const redSide = planckRadiance(filter.at + filter.offBandOffsetM, continuumTemperatureK);
  const estimatedContinuum = 0.5 * (blueSide + redSide) * filter.wide * filled;
  return Math.max(0, onBandTotalWm2Sr - estimatedContinuum);
}

export const levelsOf = (widthPx: number, heightPx: number): number =>
  Math.max(1, Math.min(12, Math.floor(Math.log2(Math.max(2, Math.min(widthPx, heightPx) / 2)))));

export const spreadOf = (level: number): number => Math.sqrt(4 ** (level + 1) * 7 / 12 - 0.75);

function distributeGaussianLevel(target: Float32Array, spreadPx: number, weight: number, levels: number): void {
  let level = 0;
  while (level < levels - 1 && spreadOf(level + 1) < spreadPx) level++;
  const varLo = spreadOf(level) ** 2;
  const varHi = spreadOf(level + 1) ** 2;
  const blend = level + 1 < levels ? Math.min(1, Math.max(0, (spreadPx ** 2 - varLo) / (varHi - varLo))) : 0;
  target[level]! += weight * (1 - blend);
  if (blend > 0) target[level + 1]! += weight * blend;
}

// source: human-eye & telescope CIE glare PSF 10 / theta^3 + 5 / theta^2 (theta in degrees) decomposed across mip pyramid levels.
export function spreads(
  widthPx: number,
  heightPx: number,
  focalPx: number,
  filter: LineFilter = PETROVA_FILTER,
): {
  readonly levels: number;
  readonly core: number;
  readonly glare: Float32Array;
  readonly glow: Float32Array;
} {
  const levels = levelsOf(widthPx, heightPx);
  const glow = new Float32Array(12);
  const glare = new Float32Array(12);
  const maxDim = Math.max(widthPx, heightPx);
  const degPerPx = 2 * Math.atan(widthPx / 2 / focalPx) * 180 / Math.PI / widthPx;
  const coreDeg = 0.55 * degPerPx + 0.035;
  const srPerPx = (degPerPx * Math.PI / 180) ** 2;
  for (const [blurPxAt1280, share] of filter.blurs) {
    distributeGaussianLevel(glow, blurPxAt1280 * widthPx / 1280, share, levels);
  }
  for (let level = 0; level < levels; level++) {
    const variancePx = spreadOf(level) ** 2;
    if (Math.sqrt(variancePx) > 0.4 * maxDim) break;
    const invVarDeg = 1 / (2 * variancePx * degPerPx * degPerPx);
    const weight = Math.exp(-invVarDeg * coreDeg * coreDeg) * Math.log(4) * 2 * Math.PI * variancePx * srPerPx * filter.glare;
    glare[level] = weight * (10 * invVarDeg ** 1.5 / 0.8862269 + 5 * invVarDeg) * (1 - Math.min(1, 1 / (2 * Math.PI * variancePx)));
  }
  distributeGaussianLevel(glare, 0.277 * maxDim, 0.012 * filter.glare, levels);
  const totalGlare = glare.reduce((acc, v) => acc + v, 0);
  const capScale = totalGlare > 0 ? Math.min(1, 0.6 / totalGlare) : 1;
  for (let level = 0; level < 12; level++) glare[level]! *= capScale;
  return { levels, core: 1 - totalGlare * capScale, glare, glow };
}

export interface PetrovaEye {
  readonly eye: Vec3;
  readonly rows: readonly [Vec3, Vec3, Vec3];
  readonly focal: number;
  readonly width: number;
  readonly height: number;
}

export interface PetrovaScene {
  readonly cover: number;
  readonly kelvin: number;
  readonly world: Vec3;
  readonly worldRadius: number;
  readonly days: number;
  readonly flying?: { readonly out: number; readonly back: number };
}

const LUMP_RATES = LUMPS.map(([periodDays]) => rate(periodDays * PHYSICS.dayS));

export function arcHourPhases(now: Moment, epoch: Moment): Vec3 {
  return [
    phase(now - epoch, LUMP_RATES[0]!),
    phase(now - epoch, LUMP_RATES[1]!),
    phase(now - epoch, LUMP_RATES[2]!),
  ];
}

export const ArcRows = new Table('ARC', {
  eye: ['x', 'y', 'z', 'focal'],
  shine: ['out', 'back', 'days', 'points'],
  hour: ['a', 'b', 'c', 'cloth'],
  share: ['a', 'b', 'c', 'mean'],
} as const);

export function arcUniformFloats(
  eye: PetrovaEye,
  scene: PetrovaScene,
  made: { readonly shine: ArrayLike<number> },
  now: Moment,
  epoch: Moment,
  clothBlend = 0,
  filter: LineFilter = PETROVA_FILTER,
): Float32Array<ArrayBuffer> {
  const unitRadiance = planckRadiance(filter.at, UNIT_K) * filter.wide;
  const [phaseA, phaseB, phaseC] = arcHourPhases(now, epoch);
  return ArcRows.write({
    eye: { x: eye.eye[0], y: eye.eye[1], z: eye.eye[2], focal: eye.focal },
    shine: {
      out: made.shine[0]! / unitRadiance * (scene.flying?.out ?? 1),
      back: made.shine[1]! / unitRadiance * (scene.flying?.back ?? 1),
      days: scene.days,
      points: POINTS,
    },
    hour: { a: phaseA, b: phaseB, c: phaseC, cloth: clothBlend },
    share: { a: LUMPS[0][1], b: LUMPS[1][1], c: LUMPS[2][1], mean: LUMP_MEAN },
  });
}

export const cellThermalInFilter = (filter: LineFilter = PETROVA_FILTER): number =>
  inFilter(ASTROPHAGE_CELL.shellTemperatureK, filter);
