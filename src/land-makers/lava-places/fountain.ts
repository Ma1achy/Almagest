// Fountains as clots of melt in flight: thrown, slowed by air, cooling by their age and size. Drawn as short streaks.
import { type Cooling, type Glow, glow, skinT } from '../planet-lava/thermal.ts';
import { n3, rnd } from '../planet-lava/fast.ts';
import { LN, type Lights } from '../planet-lava/trace.ts';
export interface Jet { x: number; y: number; z: number; height: number; share: number; tilt: number[] }
/** N clots in the air at time t. Speed from height (v2 = 2 g h); a clot of radius r keeps its core heat for r2/kappa, its skin cools as crust. */
export function clots(jets: Jet[], N: number, t: number, c: Cooling, g: Glow, o: { g?: number; wind?: number[]; seed?: number; spread?: number; floor?: (x: number, y: number) => number } = {}): Float32Array {
  const G = o.g ?? 9.81, w = o.wind ?? [0, 0], D: number[] = [], col = [0, 0, 0], sum = jets.reduce((a, j) => a + j.share * Math.sqrt(j.height), 0); let q = 0;
  for (const [J, j] of jets.entries()) { const n = Math.round(N * j.share * Math.sqrt(j.height) / sum); for (let k = 0; k < n; k++, q++) {
    const u = (a: number) => rnd(q, a, o.seed ?? 5), r = 0.028 * (1 - u(1)) ** -0.62; if (r > 0.45) continue; const gust = 0.78 + 0.34 * n3(J * 3.3, (t - u(2) * 3) * 1.1, 1.7), v0 = Math.sqrt(2 * G * j.height) * (0.42 + 0.62 * Math.sqrt(u(3))) * gust, life = 2 * v0 / G * 1.15, a = u(2) * life, th = u(4) * 6.283, sp = (0.05 + 0.13 * u(5) ** 2) * Math.sqrt(-2 * Math.log(1 - 0.98 * u(6))), kd = 0.35 * 1.2 / (1600 * r) * v0 * 0.6;      // air drag, linearised about the launch speed
    const e = Math.exp(-kd * a), f = kd > 1e-3 ? (1 - e) / kd : a, vx = v0 * (sp * Math.cos(th) + j.tilt[0]!), vy = v0 * (sp * Math.sin(th) + j.tilt[1]!), z = j.z + (v0 + G / Math.max(kd, 1e-3)) * f - G / Math.max(kd, 1e-3) * a, zz = kd > 1e-3 ? z : j.z + v0 * a - G * a * a / 2, x = j.x + (o.spread ?? 1.2) * (u(7) - 0.5) + vx * f + w[0]! * (a - f), y = j.y + 1.2 * (u(8) - 0.5) + vy * f + w[1]! * (a - f); if (zz < (o.floor ? o.floor(x, y) : j.z)) continue;
    const vz = (v0 + G / Math.max(kd, 1e-3)) * e - G / Math.max(kd, 1e-3), tear = 0.25 + 0.75 * u(9), age = Math.max(0.05, a * tear * (0.06 / r) ** 0.5 * 1.6); col.fill(0); glow(g, skinT(c, age), col); D.push(x, y, zz, vx * e + w[0]! * (1 - e), vy * e + w[1]! * (1 - e), kd > 1e-3 ? vz : v0 - G * a, r, col[0]!, col[1]!, col[2]!);
  } } return Float32Array.from(D);
}
/** The same clots as a few lights per jet, shining all ways. `see`: share not hidden by other clots. */
export function jetLights(D: Float32Array, jets: Jet[], see = 0.6): Lights { const B = 3, s = new Float64Array(jets.length * B * 7); for (let q = 0; q < D.length; q += 10) { let b = 0, d = 1e9; for (let k = 0; k < jets.length; k++) { const e = Math.hypot(D[q]! - jets[k]!.x, D[q + 1]! - jets[k]!.y); if (e < d) { d = e; b = k; } } const l = Math.min(B - 1, Math.floor(Math.max(0, (D[q + 2]! - jets[b]!.z) / jets[b]!.height) * B)), o = (b * B + l) * 7, a = 4 * Math.PI * D[q + 6]! ** 2 * see, w = D[q + 7]! * a; s[o]! += D[q]! * w; s[o + 1]! += D[q + 1]! * w; s[o + 2]! += D[q + 2]! * w; s[o + 3]! += w; for (let c = 0; c < 3; c++) s[o + 4 + c]! += D[q + 7 + c]! * a; } const L: number[] = []; for (let o = 0; o < s.length; o += 7) if (s[o + 3]! > 0) L.push(s[o]! / s[o + 3]!, s[o + 1]! / s[o + 3]!, s[o + 2]! / s[o + 3]!, 0, 0, 0, s[o + 4]!, s[o + 5]!, s[o + 6]!, 60); return Float32Array.from(L); }
void LN;
