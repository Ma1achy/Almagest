// Time, distance, haloes. Flat universe, Planck 2018 numbers as in early-universe/cosmology.py.
// Exact without radiation (0.3 % at z = 10). Units: Gyr, Msun, comoving Mpc.
import * as det from '../../core/math/det';
import { hubbleOver100 as h, matterShare as om, ordinaryMatterShare as ob, rippleStrength as s8, rippleTilt as ns } from '../time/cosmic-numbers';

const ol = 1 - om;
export const HUBBLE_GYR = 9.77792 / h;
export const BARYONS = ob / om;
const TAIL = 2 / (3 * Math.sqrt(ol)) * HUBBLE_GYR, RATIO = Math.sqrt(ol / om);
export const RHO = 2.77536627e11 * h * h * om;

export const expansion = (z: number) => Math.sqrt(om * (1 + z) * (1 + z) * (1 + z) + ol);
export const ageAt = (z: number) => TAIL * det.asinh(RATIO * det.pow(1 + z, -1.5));
export const redshiftAt = (t: number) => { const s = det.sinh(t / TAIL) / RATIO; return 1 / det.cbrt(s * s) - 1; };
export const AGE_NOW = ageAt(0);
// source: PRIOR, end of the galaxy laws: 100 Gyr after the start all has grown apart some 140 times, and nothing more falls in.
export const FURTHEST_GYR = 100;

/** Comoving distance, Mpc (Simpson in ln(1+z), 1e-6). */
export function comoving(z: number) {
  const n = 64, top = det.log1p(z), d = top / n;
  let s = 0;
  for (let i = 0; i <= n; i++) {
    const a = det.exp(i * d);
    s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * a / Math.sqrt(om * det.whole(a, 3) + ol);
  }
  return 2997.92458 / h * s * d / 3;
}

/** Radius holding 200 times the critical density, proper kpc. */
export const r200 = (m: number, z: number) => det.cbrt(3 * m / (800 * Math.PI * 277.536627 * h * h * (om * (1 + z) * (1 + z) * (1 + z) + ol)));
export const v200 = (m: number, z: number) => Math.sqrt(4.30091e-6 * m / r200(m, z));

// Growth factor, Carroll, Press & Turner (1992), 1 % or better.
function shape(z: number) {
  const e = det.whole(expansion(z), 2), a = om * det.whole(1 + z, 3) / e, l = ol / e;
  return 2.5 * a / (det.pow(a, 4 / 7) - l + (1 + a / 2) * (1 + l / 70)) / (1 + z);
}
export const growth = (z: number) => shape(z) / shape(0);

// Rms density contrast on a mass scale: Eisenstein & Hu (1998) without wiggles, top hat.
let table: Float64Array | undefined;
const LOW = 6, STEP = 0.1, COUNT = 106;
function sigmaTable() {
  const w = om * h * h, b = ob * h * h, f = ob / om, th = 2.7255 / 2.7;
  const s = 44.5 * det.log(9.83 / w) / Math.sqrt(1 + 10 * det.pow(b, 0.75));
  const al = 1 - 0.328 * det.log(431 * w) * f + 0.38 * det.log(22.3 * w) * f * f;
  const transfer = (k: number) => {
    const q = k * th * th / (w * (al + (1 - al) / (1 + det.whole(0.43 * k * s, 4))));
    const L = det.log(2 * Math.E + 1.8 * q);
    return L / (L + (14.2 + 731 / (1 + 62.5 * q)) * q * q);
  };
  const rms = (r: number) => {
    let sum = 0;
    const wave = { s: 0, c: 0 };
    for (let i = 0; i < 700; i++) {
      const k = det.pow10(-4 + 8 * (i + 0.5) / 700), x = k * r;
      if (x > 60) break;
      if (x >= 1e-2) det.turn(x / (2 * Math.PI), wave);
      const win = x < 1e-2 ? 1 : 3 * (wave.s - x * wave.c) / det.whole(x, 3);
      sum += det.pow(k, 3 + ns) * det.whole(transfer(k), 2) * win * win;
    }
    return Math.sqrt(sum);
  };
  const norm = s8 / rms(8 / h);
  return Float64Array.from({ length: COUNT }, (_, i) => norm * rms(det.cbrt(3 * det.pow10(LOW + i * STEP) / (4 * Math.PI * RHO))));
}
export function sigma(logM: number) {
  const t = table ??= sigmaTable(), x = Math.max(0, Math.min(COUNT - 1.001, (logM - LOW) / STEP)), i = Math.floor(x);
  return t[i]! * det.pow(t[i + 1]! / t[i]!, x - i);
}

/** Haloes per comoving Mpc^3 per dex of mass: Sheth & Tormen (1999), the same law early-universe is checked against. */
export function haloDensity(logM: number, z: number) {
  const s = sigma(logM), slope = -det.log(sigma(logM + 0.05) / sigma(logM - 0.05)) / (0.1 * Math.LN10);
  const nu2 = 0.707 * det.whole(1.686 / (s * growth(z)), 2);
  return 0.3222 * Math.sqrt(2 * nu2 / Math.PI) * (1 + det.pow(nu2, -0.3)) * det.exp(-nu2 / 2) * RHO / det.pow10(logM) * slope * Math.LN10;
}
export function haloBias(logM: number, z: number) {
  const nu2 = 0.707 * det.whole(1.686 / (sigma(logM) * growth(z)), 2);
  return 1 + (nu2 - 1) / 1.686 + 0.6 / (1.686 * (1 + det.pow(nu2, 0.3)));
}
