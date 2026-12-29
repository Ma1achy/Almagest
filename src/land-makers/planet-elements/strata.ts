// What lies under a place, and what a crater brings up from there.
import { type Crater, type CraterLaw, transition } from './ground/craters.ts';
import { mix, smooth } from '../planet-surfaces/core.ts';

/** Thickness in m of lava, upper crust and lower crust; mantle below. */
export interface Column { lava: number; upper: number; lower: number }
export const CRUST = { mean: 38e3, slope: 7, upper: 0.52, scale: 1 };          // GRAIL: 34 to 43 km (ABSTRACT); slope from floating equilibrium with 2550 on 3220 kg/m3, softened (DERIVED)
export function column(h: number, lava: number, scale = 1): Column { const t = Math.max(4e3, CRUST.mean + CRUST.slope * h) * scale; return { lava, upper: t * CRUST.upper, lower: t * (1 - CRUST.upper) }; }
const out = [0, 0, 0];
/** Shares of lava, lower crust and mantle in what comes from depths up to z1; shallow rock counts more (weight falls to zero at z1). */
export function dugMean(c: Column, z1: number): number[] {
  const up = (z: number) => { const x = Math.min(Math.max(z / z1, 0), 1); return 2 * x - x * x; };          // share from above depth z
  const a = up(c.lava), b = up(c.lava + c.upper), d = up(c.lava + c.upper + c.lower); out[0] = a; out[1] = d - b; out[2] = 1 - d; return out;
}
/** Shares at one depth, with borders blurred over 15 %. */
export function at(c: Column, z: number): number[] {
  const s = (b: number) => (b <= 0 ? 1 : smooth(0.85, 1.15, z / b)), a = s(c.lava), b = s(c.lava + c.upper), d = s(c.lava + c.upper + c.lower); out[0] = 1 - a; out[1] = b - Math.min(b, d); out[2] = d; return out;
}
/** Deepest rock thrown out, m: a tenth of the first cavity's width (Croft/Melosh rule, PRIOR). */
export const digDepth = (D: number, l: CraterLaw) => { const Ds = transition(l); return 0.1 * D / 1.2 * Math.max(D / Ds, 1) ** -0.15; };
/** Depth of the rock in a central peak, m: 0.086 D^1.03 in km (Grieve; PRIOR). */
export const peakDepth = (D: number) => 86 * (D / 1000) ** 1.03;
/** Changes the shares S = [lava, lower, mantle] at r radii from a crater of weight w. */
export function dig(k: Crater, r: number, w: number, c: Column, l: CraterLaw, S: number[]): void {
  const D = 2 * k.R, z = digDepth(D, l); let e = w, q: number[];
  if (r >= 1) {
    const far = (r - 1) * k.R / 1000, T = 0.14 * k.R ** 0.74 * r ** -3, own = 1 / (1 + 0.0183 * far ** 0.87);      // blanket thickness (McGetchin), share of the crater's own rock (Oberbeck): PRIOR
    e *= T / (T + 1.5) * own; q = dugMean(c, z * Math.max(0.4, 1.12 / r));
  } else {
    const cx = k.complex, big = smooth(130, 230, k.size), pk = cx * Math.max((1 - big) * smooth(0.2, 0.11, r), big * Math.exp(-(((r - 0.5) / 0.08) ** 2)));
    const g = at(c, Math.max(1, k.depth * (1 - r * r))), wall = mix(0.55, 0.65 * smooth(0.6, 0.85, r), cx), g0 = g[0]!, g1 = g[1]!, g2 = g[2]!; q = dugMean(c, 1.25 * z);
    for (let i = 0; i < 3; i++) q[i] = mix(q[i]!, [g0, g1, g2][i]!, wall);
    if (pk > 0.01) { const f = [q[0]!, q[1]!, q[2]!], b = at(c, peakDepth(D)); for (let i = 0; i < 3; i++) b[i] = mix(f[i]!, b[i]!, pk); q = b; }
  }
  for (let i = 0; i < 3; i++) S[i] = S[i]! + (q[i]! - S[i]!) * e;
}
