// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-surfaces/climate.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Zonal temperature from a one-dimensional energy balance, and rain from wind belts and the way to the sea.
import { clamp, smooth } from './core.ts';

export interface ClimateIn {
  /** Starlight at the planet, W/m2. */ flux: number; tilt: number;
  /** Infrared loss A + B (T - 273.15), W/m2; heat diffusion D, W/m2/K. Earth: 203.3, 2.09, 0.6 (PRIOR). */
  A: number; B: number; D: number;
  ocean: number; clouds: number;
  /** Rotation rate over Earth's: sets the width of the wind belts. */ spin: number;
}
export interface Climate { T: Float64Array; albedo: Float64Array; mean: number; bond: number; iceLat: number }

/** Mean daily sunlight by sine of latitude, share of the mean; averaged over the year. */
export function insolation(x: number, tilt: number): number {
  let s = 0; const n = 48, lat = Math.asin(x);
  for (let i = 0; i < n; i++) {
    const dec = Math.asin(Math.sin(tilt) * Math.sin(2 * Math.PI * (i + 0.5) / n));
    const c = clamp(-Math.tan(lat) * Math.tan(dec), -1, 1), H = Math.acos(c);
    s += (H * Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.sin(H)) / Math.PI;
  }
  return 4 * s / n;
}

export const BANDS = 90;
/** Planet albedo of a zone at temperature T (C): ice under it, clouds over it. */
const zoneAlbedo = (t: number, x: number, c: ClimateIn) => {
  const ice = 1 - smooth(-14, -3, t), ground = 0.07 * c.ocean + 0.2 * (1 - c.ocean), sun = 1 + 0.35 * x * x;   // low sun, longer paths
  const clear = 0.06 + (ground + (0.62 - ground) * ice) * 0.82;
  return Math.min(0.75, (clear * (1 - c.clouds) + 0.385 * c.clouds) * sun);
};
export function balance(c: ClimateIn): Climate {
  const T = new Float64Array(BANDS).fill(12), al = new Float64Array(BANDS), S = new Float64Array(BANDS), dx = 2 / BANDS;
  const X = (i: number) => -1 + (i + 0.5) * dx;
  for (let i = 0; i < BANDS; i++) S[i] = c.flux / 4 * insolation(X(i), c.tilt);
  // implicit steps to steady state, heat capacity 1: tridiagonal solve
  const a = new Float64Array(BANDS), b = new Float64Array(BANDS), r = new Float64Array(BANDS), dt = 0.08;
  for (let it = 0; it < 4000; it++) {
    let ch = 0;
    for (let i = 0; i < BANDS; i++) {
      const xl = X(i) - dx / 2, xr = X(i) + dx / 2, kl = i ? c.D * (1 - xl * xl) / (dx * dx) : 0, kr = i < BANDS - 1 ? c.D * (1 - xr * xr) / (dx * dx) : 0;
      al[i] = zoneAlbedo(T[i]!, X(i), c);
      const rhs = T[i]! + dt * (S[i]! * (1 - al[i]!) - c.A), diag = 1 + dt * (c.B + kl + kr), lo = -dt * kl, up = -dt * kr;
      const m = i ? lo : 0, den = diag - m * (i ? a[i - 1]! : 0);
      a[i] = up / den; b[i] = (rhs - m * (i ? b[i - 1]! : 0)) / den;
    }
    for (let i = BANDS - 1; i >= 0; i--) { r[i] = b[i]! - (i < BANDS - 1 ? a[i]! * r[i + 1]! : 0); ch = Math.max(ch, Math.abs(r[i]! - T[i]!)); T[i] = r[i]!; }
    if (ch < 1e-6) break;
  }
  let mean = 0, bond = 0, iceLat = 90;
  for (let i = 0; i < BANDS; i++) { mean += T[i]! / BANDS; bond += al[i]! * S[i]! / (c.flux / 4) / BANDS; }
  for (let i = BANDS / 2; i < BANDS; i++) if (T[i]! < -2) { iceLat = Math.asin(X(i)) * 180 / Math.PI; break; }
  return { T, albedo: al, mean, bond, iceLat };
}
/** Sea-level temperature in K at sine of latitude x. */
export function zonalT(c: Climate, x: number): number {
  const f = clamp((x + 1) / 2 * BANDS - 0.5, 0, BANDS - 1.001), i = Math.floor(f);
  return 273.15 + c.T[i]! + (c.T[i + 1]! - c.T[i]!) * (f - i);
}
/** Rain over open water by latitude, m/yr: equator, dry belt, storm belt. Belt width goes as spin^-0.5 (ours). */
export function zonalRain(x: number, spin: number): number {
  const l = Math.abs(Math.asin(x)) * 180 / Math.PI, h = clamp(30 * spin ** -0.5, 8, 80) / 30;
  const g = (c: number, w: number) => Math.exp(-((((l / h) - c) / w) ** 2));
  return 0.3 + 2.4 * g(3, 10) + 1.35 * g(48, 16) + 0.05 * g(24, 8);
}
/** East-west wind sign: trades blow to the west inside the dry belt, westerlies outside. */
export const windEast = (x: number, spin: number) => {
  const l = Math.abs(Math.asin(x)) * 180 / Math.PI, h = clamp(30 * spin ** -0.5, 8, 80);
  return smooth(h - 5, h + 5, l) * 2 - 1;
};
