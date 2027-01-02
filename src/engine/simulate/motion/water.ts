import { failed, succeeded, type Result } from '../../../core/result';
import { phase, rate, type Moment, type Rate } from '../../../universe/time/clock';
import {
  TAU,
  chance01,
  clamp,
  dcos,
  dexp,
  dpow,
  dsin,
  dtanh,
  smoothStep,
  vUnit,
  type Vec3,
} from '../../../makers/shared/motion/det';
import type { MotionLevel, SurfaceGridState } from './reach';

export interface WaterWaveComponent {
  readonly waveVecRadPerM: readonly [number, number];
  readonly waveNumberPerM: number;
  readonly wavelengthM: number;
  readonly amplitudeM: number;
  readonly omegaRadPerS: number;
  readonly turnRate: Rate;
  readonly steepness: number;
  readonly phase0Rad: number;
}

export interface WaterSurfaceSpec {
  readonly id: string;
  readonly originM: Vec3;
  readonly widthM: number;
  readonly lengthM: number;
  readonly cols: number;
  readonly rows: number;
  readonly windSpeedMps: number;
  readonly windYawRad: number;
  readonly fetchM: number;
  readonly depthM: number;
  readonly gravityMps2: number;
  readonly densityKgM3?: number;
  readonly surfaceTensionNm?: number;
  readonly waveCount?: number;
  readonly seed: number;
}

export interface WaterLevelChoice {
  readonly level: MotionLevel;
  readonly cols: number;
  readonly rows: number;
  readonly activeWaves: number;
  readonly errorM: number;
}

export interface WaterPointSample {
  readonly posM: [number, number, number];
  readonly normal: [number, number, number];
  readonly velocityMps: [number, number, number];
  readonly steepness: number;
  readonly breakingShare: number;
}

export interface WaterSurfaceState extends SurfaceGridState {
  readonly velocitiesMps: Float32Array;
  readonly breaking: Float32Array;
  readonly waves: readonly WaterWaveComponent[];
  readonly activeWaves: number;
}

export interface WaterOptions {
  readonly level?: MotionLevel;
  readonly distanceM?: number;
  readonly focalPx?: number;
  readonly maxErrorPx?: number;
}

export type WaterFault = { readonly kind: 'outside-law'; readonly law: 'water-waves'; readonly says: string };

const WATER_DENSITY_KG_M3 = 1025;
// source: IAPWS 1994 surface tension of water at 20 C, 0.0728 N/m.
const WATER_TENSION_N_M = 0.0728;

// source: Phillips 1958, J. Fluid Mech. 4:426; Hasselmann et al. 1973 (JONSWAP); Lamb 1932 gravity-capillary dispersion.
export function makeWaterWaves(spec: WaterSurfaceSpec): Result<readonly WaterWaveComponent[], WaterFault> {
  if (!(spec.widthM > 0 && spec.lengthM > 0 && spec.depthM > 0 && spec.gravityMps2 > 0 && spec.windSpeedMps >= 0)) {
    return failed({ kind: 'outside-law', law: 'water-waves', says: 'Supply positive water extent, depth, gravity and nonnegative wind speed.' });
  }
  const g = spec.gravityMps2;
  const rho = Math.max(1, spec.densityKgM3 ?? WATER_DENSITY_KG_M3);
  const sigma = Math.max(0, spec.surfaceTensionNm ?? WATER_TENSION_N_M);
  const u10 = Math.max(0.2, spec.windSpeedMps);
  const count = clamp(Math.round(spec.waveCount ?? 12), 4, 24);
  const fetchDim = (g * Math.max(50, spec.fetchM)) / (u10 * u10);
  const peakOmega = Math.max(0.25, 22 * (g / u10) * dpow(Math.min(fetchDim, 2.2e4), -0.33));
  const peakK = (peakOmega * peakOmega) / g;
  const maxWavelengthM = Math.min(Math.max(spec.widthM, spec.lengthM) * 2.5, Math.max(2, (TAU / peakK) * 1.8));
  const minWavelengthM = Math.max(0.18, Math.min(spec.widthM / spec.cols, spec.lengthM / spec.rows) * 1.5);
  const sigHeightM = spec.windSpeedMps <= 1e-4 ? 0 : 0.0016 * Math.sqrt(Math.min(fetchDim, 2.2e4)) * ((u10 * u10) / g);

  const raw: { kx: number; ky: number; k: number; wavelengthM: number; weight: number; omega: number; phase0: number }[] = [];
  let energySum = 0;
  for (let i = 0; i < count; i++) {
    const u = (i + 0.2 + 0.6 * chance01(spec.seed, 'motion.water-u', i)) / count;
    const wavelengthM = maxWavelengthM * dpow(minWavelengthM / Math.max(maxWavelengthM, minWavelengthM + 1e-4), u);
    const k = TAU / Math.max(0.05, wavelengthM);
    const kh = k * spec.depthM;
    const tanhKh = kh > 20 ? 1 : dtanh(kh);
    const omega = Math.sqrt((g * k + (sigma / rho) * k * k * k) * tanhKh);
    const r = omega / peakOmega;
    const pm = dpow(Math.max(0.2, r), -5) * dexp(-1.25 * dpow(Math.max(0.2, r), -4));
    const spreadRad = 0.62 * (2 * chance01(spec.seed, 'motion.water-dir', i) - 1) * (0.55 + 0.7 * u);
    const dir = spec.windYawRad + spreadRad;
    const directional = Math.max(0.15, dcos(spreadRad) * dcos(spreadRad));
    const energy = pm * directional * (1 / Math.max(1e-4, k));
    energySum += energy;
    raw.push({
      kx: k * dcos(dir),
      ky: k * dsin(dir),
      k,
      wavelengthM,
      weight: energy,
      omega,
      phase0: TAU * chance01(spec.seed, 'motion.water-ph', i),
    });
  }

  raw.sort((a, b) => b.wavelengthM - a.wavelengthM);
  const targetM2 = (sigHeightM * sigHeightM) / 8;
  const scale = energySum > 0 ? Math.sqrt(targetM2 / energySum) : 0;
  const waves: WaterWaveComponent[] = [];
  let slopeBudget = 0.78;
  for (let i = 0; i < raw.length; i++) {
    const w = raw[i]!;
    const amp = Math.sqrt(w.weight) * scale;
    const maxSteep = Math.min(0.45, slopeBudget / Math.max(1, raw.length - i));
    const steepness = amp * w.k > 1e-6 ? clamp(maxSteep / (amp * w.k * 2.2), 0.08, 0.75) : 0;
    slopeBudget = Math.max(0.08, slopeBudget - steepness * amp * w.k);
    waves.push({
      waveVecRadPerM: [w.kx, w.ky],
      waveNumberPerM: w.k,
      wavelengthM: w.wavelengthM,
      amplitudeM: amp,
      omegaRadPerS: w.omega,
      turnRate: rate(TAU / Math.max(1e-4, w.omega)),
      steepness,
      phase0Rad: w.phase0,
    });
  }
  return succeeded(waves);
}

export function chooseWaterLevel(
  spec: WaterSurfaceSpec,
  waves: readonly WaterWaveComponent[],
  distanceM: number,
  focalPx: number,
  maxErrorPx = 1.0,
): WaterLevelChoice {
  const dist = Math.max(0.1, distanceM);
  const pxPerM = focalPx / dist;
  let active = 0;
  let omittedM = 0;
  for (const w of waves) {
    if (w.wavelengthM * pxPerM >= 2.2 * maxErrorPx || active < 2) {
      active++;
    } else {
      omittedM += w.amplitudeM;
    }
  }
  if (active <= 3 || spec.widthM * pxPerM / spec.cols < 0.7 * maxErrorPx) {
    return {
      level: 'mark',
      cols: Math.max(3, Math.min(spec.cols, 6)),
      rows: Math.max(3, Math.min(spec.rows, 6)),
      activeWaves: Math.max(2, Math.min(active, 3)),
      errorM: omittedM,
    };
  }
  if (active < waves.length) {
    return {
      level: 'coarse',
      cols: Math.max(4, Math.ceil(spec.cols * 0.55)),
      rows: Math.max(4, Math.ceil(spec.rows * 0.55)),
      activeWaves: active,
      errorM: omittedM,
    };
  }
  return { level: 'full', cols: spec.cols, rows: spec.rows, activeWaves: waves.length, errorM: 0 };
}

// source: Tessendorf 2001, Simulating Ocean Water (Gerstner trochoidal wave synthesis).
export function sampleWaterPoint(
  waves: readonly WaterWaveComponent[],
  xM: number,
  yM: number,
  baseZM: number,
  t: Moment,
  activeWaves = waves.length,
): WaterPointSample {
  const count = Math.min(waves.length, Math.max(1, activeWaves));
  let dx = 0, dy = 0, dz = 0;
  let vx = 0, vy = 0, vz = 0;
  let dxx = 1, dxy = 0, dxz = 0;
  let dyx = 0, dyy = 1, dyz = 0;
  let steepSum = 0;

  for (let i = 0; i < count; i++) {
    const w = waves[i]!;
    if (w.amplitudeM <= 0) continue;
    const kx = w.waveVecRadPerM[0], ky = w.waveVecRadPerM[1];
    const invK = 1 / Math.max(1e-6, w.waveNumberPerM);
    const dirX = kx * invK, dirY = ky * invK;
    const theta = kx * xM + ky * yM - TAU * phase(t, w.turnRate) + w.phase0Rad;
    const s = dsin(theta), c = dcos(theta);
    const qa = w.steepness * w.amplitudeM;
    const wa = w.omegaRadPerS * w.amplitudeM;
    const ka = w.waveNumberPerM * w.amplitudeM;
    const qka = w.steepness * ka;

    dx -= qa * dirX * s;
    dy -= qa * dirY * s;
    dz += w.amplitudeM * c;

    vx += w.steepness * wa * dirX * c;
    vy += w.steepness * wa * dirY * c;
    vz += wa * s;

    dxx -= qka * dirX * dirX * c;
    dxy -= qka * dirX * dirY * c;
    dxz -= ka * dirX * s;
    dyx -= qka * dirY * dirX * c;
    dyy -= qka * dirY * dirY * c;
    dyz -= ka * dirY * s;
    steepSum += qka * Math.max(0, c);
  }

  const nx = dxy * dyz - dyy * dxz;
  const ny = dyx * dxz - dxx * dyz;
  const nz = dxx * dyy - dxy * dyx;
  const normal = vUnit([nx, ny, Math.max(0.05, nz)], [0, 0, 1]);

  return {
    posM: [xM + dx, yM + dy, baseZM + dz],
    normal,
    velocityMps: [vx, vy, vz],
    steepness: steepSum,
    breakingShare: smoothStep(0.55, 0.95, steepSum),
  };
}

export function evaluateWaterAt(
  spec: WaterSurfaceSpec,
  t: Moment,
  options: WaterOptions = {},
): Result<WaterSurfaceState, WaterFault> {
  if (!(spec.cols >= 2 && spec.rows >= 2)) {
    return failed({ kind: 'outside-law', law: 'water-waves', says: 'Supply a water grid of at least 2x2 vertices.' });
  }
  const built = makeWaterWaves(spec);
  if (!built.ok) return built;
  const waves = built.value;
  const choice: WaterLevelChoice = options.level
    ? {
        level: options.level,
        cols: options.level === 'mark' ? Math.max(3, Math.min(spec.cols, 6)) : options.level === 'coarse' ? Math.max(4, Math.ceil(spec.cols * 0.55)) : spec.cols,
        rows: options.level === 'mark' ? Math.max(3, Math.min(spec.rows, 6)) : options.level === 'coarse' ? Math.max(4, Math.ceil(spec.rows * 0.55)) : spec.rows,
        activeWaves: options.level === 'mark' ? Math.min(3, waves.length) : options.level === 'coarse' ? Math.max(3, Math.ceil(waves.length * 0.6)) : waves.length,
        errorM: options.level === 'full' ? 0 : waves.slice(Math.ceil(waves.length * 0.5)).reduce((s, w) => s + w.amplitudeM, 0),
      }
    : options.distanceM !== undefined && options.focalPx !== undefined
      ? chooseWaterLevel(spec, waves, options.distanceM, options.focalPx, options.maxErrorPx)
      : { level: 'full', cols: spec.cols, rows: spec.rows, activeWaves: waves.length, errorM: 0 };

  const { cols, rows, activeWaves, level, errorM } = choice;
  const count = cols * rows;
  const positionsM = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const velocitiesMps = new Float32Array(count * 3);
  const breaking = new Float32Array(count);

  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const yM = spec.originM[1] + (v - 0.5) * spec.lengthM;
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const xM = spec.originM[0] + (u - 0.5) * spec.widthM;
      const sample = sampleWaterPoint(waves, xM, yM, spec.originM[2], t, activeWaves);
      const idx = r * cols + c;
      positionsM[3 * idx] = sample.posM[0];
      positionsM[3 * idx + 1] = sample.posM[1];
      positionsM[3 * idx + 2] = sample.posM[2];
      normals[3 * idx] = sample.normal[0];
      normals[3 * idx + 1] = sample.normal[1];
      normals[3 * idx + 2] = sample.normal[2];
      velocitiesMps[3 * idx] = sample.velocityMps[0];
      velocitiesMps[3 * idx + 1] = sample.velocityMps[1];
      velocitiesMps[3 * idx + 2] = sample.velocityMps[2];
      breaking[idx] = sample.breakingShare;
    }
  }

  return succeeded({
    id: spec.id,
    level,
    cols,
    rows,
    positionsM,
    normals,
    velocitiesMps,
    breaking,
    waves,
    workVertices: count,
    activeWaves,
    errorM,
  });
}
