import type { Vector3 } from '../../../../core/math/vec';
import { boltzmannJK, lightSpeedMS } from '../../../../core/physics/constants';
import { planckHz, planckKelvinS } from '../../../../core/physics/light/planck';
import { falseColour, T0 } from './sky';

export interface SynchrotronShellRecord {
  readonly centreKpc: readonly [number, number, number];
  readonly radiusKpc: number;
  readonly amplitude: number;
  readonly wallWidthKpc: number;
}

export interface GalacticForegroundRecord {
  readonly seed: number;
  readonly frequencyGHz: number;
  readonly observerPosKpc: readonly [number, number, number];
  readonly scaleRadiusKpc: number;
  readonly dustScaleHeightKpc: number;
  readonly localBubbleRadiusKpc: number;
  readonly localBubbleDepth: number;
  readonly spiralArms: number;
  readonly spiralPitch: number;
  readonly spiralRefRadiusKpc: number;
  readonly spiralStrength: number;
  readonly shells: readonly SynchrotronShellRecord[];
  readonly dustTempK: number;
  readonly dustBeta: number;
  readonly electronTempK: number;
  readonly synchrotronIndex: number;
  readonly amePeakGHz: number;
  readonly ameWidthLn: number;
  readonly highLatTau353: number;
  readonly highLatFreeFree30K: number;
  readonly highLatSync30K: number;
  readonly marchSteps: number;
}

// source: cloud/cmb foreground.py (SUN, _march, columns, emission) and Planck 2015 X (A&A 594, A10).
export const MILKY_WAY_FOREGROUND_RECORD: GalacticForegroundRecord = {
  seed: 5,
  frequencyGHz: 100,
  observerPosKpc: [8.2, 0, 0.02],
  scaleRadiusKpc: 3.2,
  dustScaleHeightKpc: 0.085,
  localBubbleRadiusKpc: 0.07,
  localBubbleDepth: 0.85,
  spiralArms: 4,
  spiralPitch: 0.23,
  spiralRefRadiusKpc: 3.0,
  spiralStrength: 1.6,
  shells: [
    { centreKpc: [8.13, 0.075, 0.1], radiusKpc: 0.118, amplitude: 3.6, wallWidthKpc: 0.01 },
    { centreKpc: [8.3, -0.1, -0.06], radiusKpc: 0.112, amplitude: 2.7, wallWidthKpc: 0.014 },
    { centreKpc: [8.22, 0.05, -0.16], radiusKpc: 0.15, amplitude: 1.8, wallWidthKpc: 0.018 },
  ],
  dustTempK: 19.6,
  dustBeta: 1.55,
  electronTempK: 8000,
  synchrotronIndex: -3.1,
  amePeakGHz: 25,
  ameWidthLn: 0.5,
  highLatTau353: 2.2e-6,
  highLatFreeFree30K: 6e-6,
  highLatSync30K: 34e-6,
  marchSteps: 230,
};

// source: measured |b| > 30 deg medians of foreground.wgsl on MILKY_WAY_FOREGROUND_RECORD (50,324 Mollweide samples).
export const MILKY_WAY_HIGH_LAT_MEDIANS: readonly [number, number, number] = [
  0.049320418,
  0.006659321,
  0.60063827,
];

export const FOREGROUND_UNIFORM_FLOATS = 4 * 11;

export function packForegroundParams(
  record: GalacticForegroundRecord,
  width: number,
  height: number,
  pixelRad: number,
  explicitRays = false,
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(FOREGROUND_UNIFORM_FLOATS);
  const count = Math.min(4, record.shells.length);
  out.set([record.observerPosKpc[0], record.observerPosKpc[1], record.observerPosKpc[2], count], 0);
  out.set([record.scaleRadiusKpc, record.dustScaleHeightKpc, record.localBubbleRadiusKpc, record.localBubbleDepth], 4);
  out.set([record.spiralArms, record.spiralPitch, record.spiralRefRadiusKpc, record.spiralStrength], 8);
  out.set([0.004, 24.0, record.marchSteps, record.seed], 12);
  out.set([width, height, pixelRad, explicitRays ? 1 : 0], 16);
  for (let i = 0; i < count; i++) {
    const sh = record.shells[i]!;
    out.set([sh.centreKpc[0], sh.centreKpc[1], sh.centreKpc[2], sh.radiusKpc], 20 + 4 * i);
    out[36 + i] = sh.amplitude;
    out[40 + i] = sh.wallWidthKpc;
  }
  return out;
}

// source: cloud/cmb foreground.py (rj_to_cmb).
export function rjToCmb(frequencyGHz: number, cmbKelvin = T0): number {
  const x = planckKelvinS * 1e9 * frequencyGHz / cmbKelvin;
  const ex = Math.expm1(x);
  return (ex * ex) / (x * x * Math.exp(x));
}

// source: cloud/cmb foreground.py (gaunt), Draine (2011) radio free-free Gaunt factor.
export function gauntRadio(frequencyGHz: number, electronTempK = 8000): number {
  return Math.log(4.955e-2 / frequencyGHz) + 1.5 * Math.log(electronTempK);
}

export interface ForegroundColumns {
  readonly tau353: Float32Array;
  readonly freeFree30K: Float32Array;
  readonly sync30K: Float32Array;
  readonly mask: Float32Array;
}

function medianOf(values: number[]): number {
  if (!values.length) return 1;
  values.sort((a, b) => a - b);
  const mid = values.length >> 1;
  return values.length & 1 ? values[mid]! : 0.5 * (values[mid - 1]! + values[mid]!);
}

// source: cloud/cmb foreground.py (columns); |b| > 30 deg median tie to Planck all-sky averages.
export function normaliseForegroundColumns(
  rawRgba: Float32Array,
  dirZ: Float32Array,
  record: GalacticForegroundRecord,
): ForegroundColumns {
  const count = dirZ.length;
  const hiDust: number[] = [];
  const hiFf: number[] = [];
  const hiSync: number[] = [];
  for (let i = 0; i < count; i++) {
    const mask = rawRgba[4 * i + 3]!;
    if (mask > 0.5 && Math.abs(dirZ[i]!) > 0.5) {
      hiDust.push(rawRgba[4 * i]!);
      hiFf.push(rawRgba[4 * i + 1]!);
      hiSync.push(rawRgba[4 * i + 2]!);
    }
  }
  const medDust = Math.max(1e-12, medianOf(hiDust));
  const medFf = Math.max(1e-12, medianOf(hiFf));
  const medSync = Math.max(1e-12, medianOf(hiSync));
  const tau353 = new Float32Array(count);
  const freeFree30K = new Float32Array(count);
  const sync30K = new Float32Array(count);
  const mask = new Float32Array(count);
  const sDust = record.highLatTau353 / medDust;
  const sFf = record.highLatFreeFree30K / medFf;
  const sSync = record.highLatSync30K / medSync;
  for (let i = 0; i < count; i++) {
    tau353[i] = rawRgba[4 * i]! * sDust;
    freeFree30K[i] = rawRgba[4 * i + 1]! * sFf;
    sync30K[i] = rawRgba[4 * i + 2]! * sSync;
    mask[i] = rawRgba[4 * i + 3]!;
  }
  return { tau353, freeFree30K, sync30K, mask };
}

export interface ForegroundEmissionUk {
  readonly dustUk: number;
  readonly freeFreeUk: number;
  readonly synchrotronUk: number;
  readonly spinningUk: number;
  readonly totalUk: number;
}

// source: cloud/cmb foreground.py (emission).
export function foregroundEmissionUk(
  tau353: number,
  freeFree30K: number,
  sync30K: number,
  record: GalacticForegroundRecord,
  frequencyGHz = record.frequencyGHz,
): ForegroundEmissionUk {
  const nu = frequencyGHz * 1e9;
  const kCmb = rjToCmb(frequencyGHz);
  const intensity = tau353 * ((frequencyGHz / 353) ** record.dustBeta) * planckHz(nu, record.dustTempK);
  const dustK = intensity * lightSpeedMS * lightSpeedMS / (2 * nu * nu * boltzmannJK) * kCmb;
  const ffK = freeFree30K * ((30 / frequencyGHz) ** 2) * gauntRadio(frequencyGHz, record.electronTempK) / gauntRadio(30, record.electronTempK) * kCmb;
  const syncK = sync30K * ((frequencyGHz / 30) ** record.synchrotronIndex) * kCmb;
  const ameShape = (g: number) => Math.exp(-0.5 * ((Math.log(g / record.amePeakGHz) / record.ameWidthLn) ** 2)) * ((30 / g) ** 2);
  const ameK = tau353 * 8 * ameShape(frequencyGHz) / ameShape(30) * kCmb;
  const dustUk = dustK * 1e6;
  const freeFreeUk = ffK * 1e6;
  const synchrotronUk = syncK * 1e6;
  const spinningUk = ameK * 1e6;
  return { dustUk, freeFreeUk, synchrotronUk, spinningUk, totalUk: dustUk + freeFreeUk + synchrotronUk + spinningUk };
}

export function foregroundScaleCoeff(
  record: GalacticForegroundRecord,
  highLatMedians: readonly [number, number, number] = MILKY_WAY_HIGH_LAT_MEDIANS,
  frequencyGHz = record.frequencyGHz,
): Vector3 {
  const unitDust = foregroundEmissionUk(record.highLatTau353 / Math.max(1e-12, highLatMedians[0]), 0, 0, record, frequencyGHz).totalUk;
  const unitFf = foregroundEmissionUk(0, record.highLatFreeFree30K / Math.max(1e-12, highLatMedians[1]), 0, record, frequencyGHz).totalUk;
  const unitSync = foregroundEmissionUk(0, 0, record.highLatSync30K / Math.max(1e-12, highLatMedians[2]), record, frequencyGHz).totalUk;
  const invT0 = 1 / (T0 * 1e6);
  return [unitDust * invT0, unitFf * invT0, unitSync * invT0];
}

// source: cloud/cmb sheets.py (wide_scale).
const WIDE_HIGH_STOPS: readonly Vector3[] = [
  [0.97, 0.94, 0.86],
  [0.99, 0.78, 0.45],
  [0.90, 0.42, 0.14],
  [0.62, 0.12, 0.10],
  [0.45, 0.10, 0.25],
  [0.62, 0.35, 0.60],
  [0.90, 0.82, 0.92],
  [1.0, 1.0, 1.0],
];

export function wideScaleColour(uk: number, linearUk = 120, topUk = 2.5e5): Vector3 {
  if (uk < 0) return falseColour(uk, 450);
  const u = Math.min(1, Math.max(0, Math.asinh(uk / linearUk) / Math.asinh(topUk / linearUk)));
  const a = u * 7;
  const idx = Math.min(6, Math.floor(a));
  const f = a - idx;
  const c0 = WIDE_HIGH_STOPS[idx]!;
  const c1 = WIDE_HIGH_STOPS[idx + 1]!;
  return [
    c0[0] * (1 - f) + c1[0] * f,
    c0[1] * (1 - f) + c1[1] * f,
    c0[2] * (1 - f) + c1[2] * f,
  ];
}
