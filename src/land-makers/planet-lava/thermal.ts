// Heat of molten rock: how a fresh surface cools, how thick its crust is, and the light it gives.
// Exact up to its stated inputs: one-dimensional conduction with melting heat, radiation and air convection.
import { SIGMA, cie, planck } from '../planet-surfaces/materials.ts';

export interface Melt { erupt: number; solidus: number; k: number; rho: number; c: number; latent: number }
/** Hawaiian-type basalt. PRIOR: eruption 1443 K, solidus 1263 K, latent heat 4e5 J/kg. */
export const BASALT: Melt = { erupt: 1443, solidus: 1263, k: 1.1, rho: 2200, c: 1150, latent: 4.0e5 };
/** Broad-band emissivity: 0.80 molten to 0.95 crusted. Sources disagree (0.60 to 0.88 for melt); see the review. */
export const emissivity = (T: number, m = BASALT) => 0.95 - 0.15 * Math.min(1, Math.max(0, (T - 1000) / (m.erupt - 1000)));

export interface Cooling { lt0: number; dl: number; T: Float64Array; crust: Float64Array }
/** Skin temperature and crust thickness against log10(seconds) since the surface was exposed. hAir: convection, W/m2/K (0 on an airless world). */
export function cool(m: Melt = BASALT, ambient = 295, hAir = 50, n = 110): Cooling {
  const z = new Float64Array(n), T = new Float64Array(n).fill(m.erupt); for (let i = 1, d = 1.5e-5; i < n; i++, d *= 1.115) z[i] = z[i - 1]! + d;
  const lt0 = -2, dl = 0.05, N = 181, out = { lt0, dl, T: new Float64Array(N), crust: new Float64Array(N) };
  const a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), r = new Float64Array(n), ceff = (t: number) => m.c + (t > m.solidus && t < m.erupt ? m.latent / (m.erupt - m.solidus) : 0);
  let t = 0, dt = 2e-5, k = 0;
  while (k < N) {
    const target = 10 ** (lt0 + k * dl), step = Math.min(dt, target - t); let Ts = T[0]!; const old = T.slice();
    for (let it = 0; it < 4; it++) {                     // implicit step, surface loss linearised about Ts
      const e = emissivity(Ts, m), loss = e * SIGMA * (Ts ** 4 - ambient ** 4) + hAir * (Ts - ambient), dloss = 4 * e * SIGMA * Ts ** 3 + hAir;
      for (let i = 0; i < n; i++) {
        const up = i ? m.k / (z[i]! - z[i - 1]!) : 0, dn = i < n - 1 ? m.k / (z[i + 1]! - z[i]!) : 0, dz = (i ? (z[i]! - z[i - 1]!) / 2 : 0) + (i < n - 1 ? (z[i + 1]! - z[i]!) / 2 : 0), C = m.rho * ceff((T[i]! + old[i]!) / 2) * dz / step;
        a[i] = -up; c[i] = -dn; b[i] = C + up + dn; r[i] = C * old[i]!; if (i === 0) { b[0]! += dloss; r[0]! += dloss * Ts - loss; }
      }
      for (let i = 1; i < n; i++) { const w = a[i]! / b[i - 1]!; b[i]! -= w * c[i - 1]!; r[i]! -= w * r[i - 1]!; }
      T[n - 1] = r[n - 1]! / b[n - 1]!; for (let i = n - 2; i >= 0; i--) T[i] = (r[i]! - c[i]! * T[i + 1]!) / b[i]!; Ts = T[0]!;
    }
    t += step; dt = Math.max(2e-5, t * 0.02);
    if (t >= target * (1 - 1e-12)) { out.T[k] = T[0]!; let i = 0; while (i < n - 1 && T[i]! < m.solidus) i++; out.crust[k] = i ? z[i - 1]! + (z[i]! - z[i - 1]!) * (m.solidus - T[i - 1]!) / (T[i]! - T[i - 1]!) : 0; k++; }
  }
  return out;
}
const at = (c: Cooling, A: Float64Array, s: number) => { const x = Math.min(Math.max((Math.log10(Math.max(s, 1e-9)) - c.lt0) / c.dl, 0), A.length - 1.001), i = x | 0; return A[i]! + (A[i + 1]! - A[i]!) * (x - i); };
export const skinT = (c: Cooling, seconds: number) => at(c, c.T, seconds);
export const crustOf = (c: Cooling, seconds: number) => at(c, c.crust, seconds);

// ---- light. Colours are linear BT.2020, in cd/m2: hot rock lies outside the sRGB triangle.
const M2020 = [1.7166512, -0.3556708, -0.2533663, -0.6666844, 1.6164812, 0.0157685, 0.0176399, -0.0427706, 0.9421031];
/** XYZ in cd/m2 to linear BT.2020 with a D65 white. */
export const xyzTo2020 = (x: number, y: number, z: number): [number, number, number] => [0, 3, 6].map(i => M2020[i]! * x + M2020[i + 1]! * y + M2020[i + 2]! * z) as [number, number, number];
export function spectrum(f: (um: number) => number): [number, number, number] { let X = 0, Y = 0, Z = 0; for (let l = 0.38; l < 0.7801; l += 0.004) { const c = cie(l), v = f(l) * 0.004 * 683; X += c[0] * v; Y += c[1] * v; Z += c[2] * v; } return xyzTo2020(X, Y, Z); }
export interface Glow { t0: number; dt: number; n: number; v: Float32Array }
/** Table of emitted light against temperature. `um` given: radiance in up to three infrared bands (W/m2/sr/um) in place of colour. */
export function glowTable(um?: number[], t0 = 300, t1 = 3800): Glow {
  const dt = 5, n = Math.ceil((t1 - t0) / dt) + 2, v = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const T = t0 + i * dt, e = um ? 0.95 : emissivity(T), c = um ? [0, 1, 2].map(j => e * planck(um[j % um.length]!, T)) : spectrum(l => e * planck(l, T)); for (let j = 0; j < 3; j++) v[i * 3 + j] = Math.log(Math.max(c[j]!, 1e-38)); }
  return { t0, dt, n, v };
}
export function glow(g: Glow, T: number, out: Float32Array | number[], gain = 1): void { const x = Math.min(Math.max((T - g.t0) / g.dt, 0), g.n - 1.001), i = x | 0, f = x - i; for (let j = 0; j < 3; j++) out[j]! += gain * Math.exp(g.v[i * 3 + j]! * (1 - f) + g.v[i * 3 + 3 + j]! * f); }
