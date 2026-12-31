import { brightnessTemperatureK, planckUm } from '../../../core/physics/light/planck';
import { SIGMA } from './materials.ts';
import { clamp } from './core.ts';

/** Surface temperature through one day, after enough days to settle. Soil after Hayne et al. 2017 (values PRIOR except the 7 cm scale). */
export function dayCurve(o: { flux: number; albedo: number; day: number; lat: number; H?: number; heat?: number; steps?: number; days?: number; n?: number }): Float64Array {
  const steps = o.steps ?? 6000, days = o.days ?? 12, n = o.n ?? 26, H = o.H ?? 0.07, dt = o.day / steps, z = new Float64Array(n), T = new Float64Array(n), eps = 0.95;
  for (let i = 1, d = 0.0025; i < n; i++, d *= 1.17) z[i] = z[i - 1]! + d;
  const mean = (o.flux * (1 - o.albedo) * Math.cos(o.lat) / Math.PI / (eps * SIGMA)) ** 0.25; T.fill(mean * 0.94);
  const out = new Float64Array(steps), rho = z.map(x => 1800 - 700 * Math.exp(-x / H)), kc = rho.map(r => 0.0034 - (0.0034 - 0.00074) * (1800 - r) / 700), F = new Float64Array(n);
  for (let s = 0; s < steps * days; s++) {
    const mu = Math.max(0, Math.cos(o.lat) * Math.cos(2 * Math.PI * (s % steps) / steps)), sun = o.flux * (1 - o.albedo * (1 + 0.5 * (1 - mu) ** 3)) * mu;
    for (let i = 0; i < n - 1; i++) { const Tm = (T[i]! + T[i + 1]!) / 2, k = (kc[i]! + kc[i + 1]!) / 2 * (1 + 2.7 * (Tm / 350) ** 3); F[i] = k * (T[i + 1]! - T[i]!) / (z[i + 1]! - z[i]!); }
    F[n - 1] = o.heat ?? 0.018;
    const k0 = F[0]! / (T[1]! - T[0]! || 1e-9); let Ts = T[0]!;
    for (let i = 0; i < 4; i++) Ts -= (eps * SIGMA * Ts ** 4 - sun - k0 * (T[1]! - Ts)) / (4 * eps * SIGMA * Ts ** 3 + k0);
    T[0] = clamp(Ts, 20, 1000);
    for (let i = 1; i < n; i++) { const c = Math.max(100, -3.61 + 2.74 * T[i]! + 2.36e-3 * T[i]! ** 2 - 1.234e-5 * T[i]! ** 3 + 8.91e-9 * T[i]! ** 4), dz = i < n - 1 ? (z[i + 1]! - z[i - 1]!) / 2 : z[i]! - z[i - 1]!; T[i]! += dt * (F[i]! - F[i - 1]!) / (rho[i]! * c * dz); }
    if (s >= steps * (days - 1)) out[s % steps] = T[0]!;
  }
  return out;
}
export interface DayTable { lat: number[]; T: Float64Array[] }
export function dayTable(flux: number, albedo: number, day: number, heat = 0.018): DayTable {
  const lat = [0, 0.5, 0.95, 1.3, 1.5]; return { lat, T: lat.map(l => dayCurve({ flux, albedo, day, lat: l, heat, steps: 3000, days: 6 })) };
}
export function lookup(t: DayTable, lat: number, h: number): number {
  const a = Math.min(Math.abs(lat), 1.4999); let i = 0; while (a > t.lat[i + 1]!) i++;
  const n = t.T[0]!.length, x = ((h / (2 * Math.PI)) % 1 + 1) % 1 * n, j = Math.floor(x) % n, k = (j + 1) % n, f = x - Math.floor(x), v = (T: Float64Array) => T[j]! + (T[k]! - T[j]!) * f, w = (a - t.lat[i]!) / (t.lat[i + 1]! - t.lat[i]!);
  return v(t.T[i]!) * (1 - w) + v(t.T[i + 1]!) * w;
}
/** Lava skin temperature, K, a time after it was exposed. First second: contact cooling from eruption heat (ours);
 *  then 303 - 140 log10(hours) C (Hon et al. 1994, quoted); joined where they meet; never below the ground's own balance. */
export function crustT(hours: number, T0: number, erupt = 1420): number {
  const h = Math.max(hours, 1e-7), hon = 576 - 140 * Math.log10(h), radiative = erupt * (1 + h * 3600 / 1.2) ** -0.105;
  const T = Math.min(hon, radiative, erupt); return (Math.max(T, 0) ** 4 + T0 ** 4) ** 0.25;
}
// source: planet-surfaces render.ts glow, fresh melt shows for half a thousandth of an hour in the share of the ground that is cracked, and its light joins that of the crust; read at the red end
const FRESH_HOURS = 10 ** -3.3, RED_UM = 0.62;
export function crackedT(crustK: number, share: number): number {
  if (!(share > 0)) return crustK;
  return brightnessTemperatureK(RED_UM, share * planckUm(RED_UM, crustT(FRESH_HOURS, crustK)) + (1 - share) * planckUm(RED_UM, crustK));
}
