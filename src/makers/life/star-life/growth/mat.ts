import { steps, window, type Moment } from '../../../../universe/time/clock';
import { atOnce } from '../../../cosmos/galaxy/slices';
import { PHYSICS } from '../constants';
import { SOL } from '../spread/infection';
import { course, phase } from '../rules';
import { smoothStep } from '../random';
import {
  starGradientNoise,
  starNoiseVector,
  supergranuleCellAt,
  supergranuleWall,
  surfaceMagneticFieldAt,
  type SurfaceMagneticField,
  type Vec3,
} from './surface-noise';

export interface MatStar {
  readonly field: SurfaceMagneticField;
  readonly seed: number;
  readonly super: number;
  readonly hours: number;
}

export interface MatForm {
  readonly seed: number;
  readonly days: number;
  readonly rot: number;
}

// source: cloud/star-life mat.h and infected.py Mat constants: keyframe cadence in days, two chromospheric float decks in stellar radii.
export const KEY = 1.3;
export const MAT = {
  soft: 0.42,
  foundering: 0.30,
  thick: 2.6,
  decks: [1.004, 1.010] as const,
  later: KEY,
  upper: 0.4,
  thin: 0.22,
  stir: 0.10,
  seed: 5,
} as const;

const dot3 = (left: Vec3, right: Vec3): number => left[0] * right[0] + left[1] * right[1] + left[2] * right[2];

function normalize3(vec: Vec3): Vec3 {
  const invLen = 1 / Math.sqrt(dot3(vec, vec));
  return [vec[0] * invLen, vec[1] * invLen, vec[2] * invLen];
}

const gaussianBell = (x: number): number => Math.exp(-x * x);

function fbm3(posX: number, posY: number, posZ: number, seed: number, octaves: number, gain: number): number {
  let amplitude = 1;
  let total = 0;
  let norm = 0;
  let x = posX;
  let y = posY;
  let z = posZ;
  for (let octave = 0; octave < octaves; octave++) {
    total += amplitude * starGradientNoise(x, y, z, seed + 101 * octave);
    norm += amplitude * amplitude;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 5.3;
    z = z * 2.03 + 9.7;
    amplitude *= gain;
  }
  return total / Math.sqrt(norm);
}

function surfaceStreamPsi(posX: number, posY: number, posZ: number, seed: number, days: number): number {
  const x = posX + 0.31 * days * 0.010;
  const y = posY + 0.17 * days * 0.010;
  const z = posZ - 0.23 * days * 0.010;
  return (
    0.30 * starGradientNoise(x * 2.6, y * 2.6, z * 2.6, seed) +
    0.095 * starGradientNoise(x * 6.3, y * 6.3, z * 6.3 + days * 0.021, seed + 1) +
    0.018 * starGradientNoise(x * 15 + days * 0.05, y * 15, z * 15, seed + 2)
  );
}

const FLOW_FD_STEP = 0.004;

function advectBackStep(point: Vec3, sampleAt: Vec3, seed: number, days: number, dt: number): Vec3 {
  const [sx, sy, sz] = sampleAt;
  const awayFromPole = Math.abs(sz) < 0.9;
  let eastX = awayFromPole ? -sy : 0;
  let eastY = awayFromPole ? sx : -sz;
  let eastZ = awayFromPole ? 0 : sy;
  const eastInv = 1 / Math.sqrt(eastX * eastX + eastY * eastY + eastZ * eastZ);
  eastX *= eastInv;
  eastY *= eastInv;
  eastZ *= eastInv;
  const northX = sy * eastZ - sz * eastY;
  const northY = sz * eastX - sx * eastZ;
  const northZ = sx * eastY - sy * eastX;
  const centerPsi = surfaceStreamPsi(sx, sy, sz, seed, days);
  const unitScale = 1 / Math.sqrt(1 + FLOW_FD_STEP * FLOW_FD_STEP);
  const dPsiEast = (
    surfaceStreamPsi((sx + eastX * FLOW_FD_STEP) * unitScale, (sy + eastY * FLOW_FD_STEP) * unitScale, (sz + eastZ * FLOW_FD_STEP) * unitScale, seed, days) -
    centerPsi
  ) / FLOW_FD_STEP;
  const dPsiNorth = (
    surfaceStreamPsi((sx + northX * FLOW_FD_STEP) * unitScale, (sy + northY * FLOW_FD_STEP) * unitScale, (sz + northZ * FLOW_FD_STEP) * unitScale, seed, days) -
    centerPsi
  ) / FLOW_FD_STEP;
  const moveEast = -dt * (dPsiNorth + 0.55 * (sz * sz - 0.22) * Math.sqrt(Math.max(1 - sz * sz, 0)));
  const moveNorth = dt * dPsiEast;
  return normalize3([
    point[0] + eastX * moveEast + northX * moveNorth,
    point[1] + eastY * moveEast + northY * moveNorth,
    point[2] + eastZ * moveEast + northZ * moveNorth,
  ]);
}

export function matField(star: MatStar, form: MatForm, direction: Vec3, footprintRadii: number): number {
  let traced = direction;
  const stepCount = 26;
  const dt = MAT.stir / stepCount;
  for (let step = 0; step < stepCount; step++) {
    const stepDays = form.days - step * dt * 6;
    const midPoint = advectBackStep(traced, traced, form.seed, stepDays, 0.5 * dt);
    traced = advectBackStep(traced, midPoint, form.seed, stepDays, dt);
  }
  let value =
    0.74 * fbm3(traced[0] * 2.3, traced[1] * 2.3, traced[2] * 2.3, form.seed + 11, 3, 0.62) +
    0.46 * fbm3(traced[0] * 9, traced[1] * 9, traced[2] * 9, form.seed + 14, 3, 0.66);
  const superSize = star.super;
  if (footprintRadii < 0.3 * superSize) {
    value +=
      0.15 *
      fbm3(traced[0] * 46, traced[1] * 46, traced[2] * 46, form.seed + 17, 3, 0.7) *
      smoothStep(0.3 * superSize, 0.1 * superSize, footprintRadii);
  }
  const cellCoords: Vec3 = [direction[0] / superSize, direction[1] / superSize, direction[2] / superSize];
  const warp = starNoiseVector(cellCoords, 1.3, star.seed + 21);
  const wallDist = supergranuleWall(
    (cellCoords[0] + warp[0] * 0.22) * 0.8,
    (cellCoords[1] + warp[1] * 0.22) * 0.8,
    (cellCoords[2] + warp[2] * 0.22) * 0.8,
    star.seed + 23,
    star.hours / 30,
  );
  value += 0.20 * (gaussianBell(Math.max(wallDist, 0) / 0.34) - 0.35) * smoothStep(1.2 * superSize, 0.4 * superSize, footprintRadii);

  const bVec = surfaceMagneticFieldAt(star.field, direction);
  const bRadial = dot3(bVec, direction);
  const bHoriz = Math.hypot(
    bVec[0] - direction[0] * bRadial,
    bVec[1] - direction[1] * bRadial,
    bVec[2] - direction[2] * bRadial,
  );
  const absRadial = Math.abs(bRadial);
  value += 0.30 * smoothStep(12, 90, bHoriz) * bHoriz / (bHoriz + 1.5 * absRadial + 1) - 1.5 * smoothStep(120, 700, absRadial);

  if (form.rot > 0) {
    const jitter = starNoiseVector(traced, 21, form.seed + 31);
    const warped: Vec3 = [traced[0] + jitter[0] * 0.018, traced[1] + jitter[1] * 0.018, traced[2] + jitter[2] * 0.018];
    const coarseHole = supergranuleCellAt(warped[0] * 13, warped[1] * 13, warped[2] * 13, form.seed + 32, 0);
    const fineHole = supergranuleCellAt(warped[0] * 34, warped[1] * 34, warped[2] * 34, form.seed + 33, 0);
    const radius1 = 0.50 * coarseHole.id * form.rot;
    const radius2 = 0.62 * fineHole.id * form.rot;
    const rim = coarseHole.id > 0.25 ? 0.32 * gaussianBell((coarseHole.distance - radius1 - 0.07) / 0.06) : 0;
    const sink1 = coarseHole.id > 0.25 ? smoothStep(radius1 + 0.10, radius1 - 0.06, coarseHole.distance) : 0;
    const sink2 = fineHole.id > 0.4 ? 0.85 * smoothStep(radius2 + 0.12, radius2 - 0.08, fineHole.distance) : 0;
    value += form.rot * rim - form.rot * 1.7 * Math.max(sink1, sink2);
  }
  return value - 0.10 * fbm3(direction[0] * 5, direction[1] * 5, direction[2] * 5, form.seed + 19, 2, 0.6);
}

export function matNearField(
  star: MatStar,
  form: MatForm,
  direction: Vec3,
  footprintRadii: number,
  radiusMm: number,
  swirl = 0,
): number {
  const scale = 1 / (1.6 * star.super);
  const seed = form.seed + 40;
  const eps = 0.012 / scale;
  const smallPsi = (pt: Vec3): number => {
    const x = pt[0] * scale + 0.3 * swirl;
    const y = pt[1] * scale - 0.2 * swirl;
    const z = pt[2] * scale + 0.5 * swirl;
    return (
      0.55 * starGradientNoise(x, y, z, seed) +
      0.105 * starGradientNoise(x * 2.7, y * 2.7, z * 2.7, seed + 1) +
      0.018 * starGradientNoise(x * 7.1, y * 7.1, z * 7.1, seed + 2) +
      0.0030 * starGradientNoise(x * 17, y * 17, z * 17, seed + 3)
    );
  };
  let traced = direction;
  for (let step = 0; step < 24; step++) {
    const east = normalize3(Math.abs(traced[2]) < 0.9 ? [-traced[1], traced[0], 0] : [0, -traced[2], traced[1]]);
    const north: Vec3 = [
      traced[1] * east[2] - traced[2] * east[1],
      traced[2] * east[0] - traced[0] * east[2],
      traced[0] * east[1] - traced[1] * east[0],
    ];
    const center = smallPsi(traced);
    const slopeAlong = (tangent: Vec3): number =>
      (smallPsi(normalize3([traced[0] + tangent[0] * eps, traced[1] + tangent[1] * eps, traced[2] + tangent[2] * eps])) - center) /
      (eps * scale);
    const dNorth = slopeAlong(north);
    const dEast = slopeAlong(east);
    const stepSize = 0.62 / scale / 24;
    traced = normalize3([
      traced[0] - stepSize * (east[0] * dNorth - north[0] * dEast),
      traced[1] - stepSize * (east[1] * dNorth - north[1] * dEast),
      traced[2] - stepSize * (east[2] * dNorth - north[2] * dEast),
    ]);
  }
  return (
    matField(star, form, traced, footprintRadii) +
    0.20 * fbm3(traced[0] * radiusMm * 0.30, traced[1] * radiusMm * 0.30, traced[2] * radiusMm * 0.30, form.seed + 60, 4, 0.68) +
    0.05 * fbm3(direction[0] * radiusMm * 1.7, direction[1] * radiusMm * 1.7, direction[2] * radiusMm * 1.7, form.seed + 65, 3, 0.7)
  );
}

export function matDepth(fieldValue: number, cut: number, softness: number): number {
  const core = Math.max((fieldValue - cut) / softness, 0) ** 2 * 0.55;
  const veil = Math.max((fieldValue - cut) / softness + 0.9, 0) ** 2;
  return MAT.thick * (core / (1 + core) + 0.055 * veil / (1 + veil));
}

// source: Fibonacci spherical lattice for uniform spherical quadrature.
export function evenly(count: number): Vec3[] {
  return Array.from({ length: count }, (_, index): Vec3 => {
    const z = 1 - 2 * (index + 0.5) / count;
    const azimuth = Math.PI * (1 + Math.sqrt(5)) * (index + 0.5);
    const ring = Math.sqrt(1 - z * z);
    return [ring * Math.cos(azimuth), ring * Math.sin(azimuth), z];
  });
}

export const PLACES_TRIED = 40000;

export function* matSampleSteps(
  star: MatStar,
  form: MatForm,
  fromIndex = 0,
  toIndex = PLACES_TRIED,
  totalPlaces = PLACES_TRIED,
): Generator<void, Float32Array<ArrayBuffer>> {
  const points = evenly(totalPlaces).slice(fromIndex, toIndex);
  const out = new Float32Array(points.length);
  for (let i = 0; i < points.length; i++) {
    out[i] = matField(star, form, points[i]!, 0.02);
    yield;
  }
  return out;
}

export const matSample = (
  star: MatStar,
  form: MatForm,
  fromIndex = 0,
  toIndex = PLACES_TRIED,
  totalPlaces = PLACES_TRIED,
): Float32Array<ArrayBuffer> => atOnce(matSampleSteps(star, form, fromIndex, toIndex, totalPlaces));

export function cutOf(histogramCounts: ArrayLike<number>, targetCover: number, softness: number): number {
  if (targetCover <= 0) return 9e9;
  let total = 0;
  let minBin = 4096;
  let maxBin = 0;
  for (let bin = 0; bin < 4096; bin++) {
    if (histogramCounts[bin]) {
      total += histogramCounts[bin]!;
      minBin = Math.min(minBin, bin);
      maxBin = bin;
    }
  }
  const valueOfBin = (bin: number): number => (bin + 0.5) / 409.6 - 5;
  let low = valueOfBin(minBin) - 3;
  let high = valueOfBin(maxBin);
  for (let iter = 0; iter < 40; iter++) {
    const mid = 0.5 * (low + high);
    let covered = 0;
    for (let bin = minBin; bin <= maxBin; bin++) {
      if (histogramCounts[bin]) covered += histogramCounts[bin]! * (1 - Math.exp(-matDepth(valueOfBin(bin), mid, softness)));
    }
    if (covered / total > targetCover) low = mid;
    else high = mid;
  }
  return 0.5 * (low + high);
}

export function meanOf(histogramCounts: ArrayLike<number>): number {
  let count = 0;
  let weightedSum = 0;
  for (let bin = 0; bin < 4096; bin++) {
    count += histogramCounts[bin]!;
    weightedSum += histogramCounts[bin]! * ((bin + 0.5) / 409.6 - 5);
  }
  return count ? weightedSum / count : 0;
}

export function between(cut: number, softness: number, mean: number, share: number): { readonly cut: number; readonly soft: number } {
  const flatten = Math.sqrt(1 - 2 * share * (1 - share) * (1 - 0.85));
  return { cut: mean + (cut - mean) * flatten, soft: softness * flatten };
}

export function cutFor(samples: ArrayLike<number>, targetCover: number, softness: number): number {
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < samples.length; i++) {
    low = Math.min(low, samples[i]!);
    high = Math.max(high, samples[i]!);
  }
  if (targetCover <= 0) return 9e9;
  low -= 3;
  for (let iter = 0; iter < 40; iter++) {
    const mid = 0.5 * (low + high);
    let covered = 0;
    for (let i = 0; i < samples.length; i++) covered += 1 - Math.exp(-matDepth(samples[i]!, mid, softness));
    if (covered / samples.length > targetCover) low = mid;
    else high = mid;
  }
  return 0.5 * (low + high);
}

export function founders(seed: number, year: number): number {
  const solCourse = course(SOL, 0, seed, -1, 0, 5);
  if (!solCourse) return 0;
  const current = phase(solCourse, year);
  if (!current.falling) return 0;
  const drop = Math.min(1, Math.max(0, Math.log(0.97 * solCourse.K / Math.max(current.cover, 1e-9))));
  return drop * drop * (3 - 2 * drop);
}

export function growthAt(
  growthSeed: number,
  keyIndex: number,
  courseState?: { readonly seed: number; readonly year: number },
): MatForm {
  const rot = courseState
    ? Math.round(100 * founders(courseState.seed, courseState.year + keyIndex * KEY * PHYSICS.dayS / PHYSICS.julianYearS)) / 100
    : 0;
  return { seed: growthSeed, days: keyIndex * KEY, rot };
}

export function keyWindowAt(now: Moment, epoch: Moment): { readonly key: number; readonly share: number } {
  const currentWindow = window(now - epoch, steps(KEY * PHYSICS.dayS));
  return { key: Number(currentWindow.number), share: currentWindow.share };
}

export const softAt = (rot: number): number => MAT.soft + (MAT.foundering - MAT.soft) * rot;

// source: owner's brief part 3: two float decks sorted by hunger; upper deck (1.010 R_star, share 0.4) holds hungry empty cells (mean fullness ~0.12), lower deck (1.004 R_star, share 0.6) holds fed cells (mean fullness ~0.78).
export interface MatDeckLayer {
  readonly radiusOverStar: number;
  readonly depthShare: number;
  readonly meanFullness01: number;
  readonly ageLagDays: number;
}

export const MAT_HUNGER_DECKS: readonly [MatDeckLayer, MatDeckLayer] = [
  { radiusOverStar: MAT.decks[0], depthShare: 1 - MAT.upper, meanFullness01: 0.78, ageLagDays: 0 },
  { radiusOverStar: MAT.decks[1], depthShare: MAT.upper, meanFullness01: 0.12, ageLagDays: MAT.later },
];
