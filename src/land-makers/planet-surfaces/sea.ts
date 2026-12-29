// Seas: a wave spectrum by wind and gravity, split at the pixel into drawn waves and slope variance.
import { type V3, Rand, clamp, normalQuantile, normalCdf, noise, shown, smooth } from './core.ts';

export interface Liquid { g: number; /** surface tension over density, m3/s2 */ tension: number; n: number; /** air to liquid density over Earth's */ push: number }
export const WATER: Liquid = { g: 9.81, tension: 7.3e-5, n: 1.34, push: 1 };
/** Titan's sea: density 560 kg/m3, tension 0.018 N/m, air 5.4 kg/m3 (PRIOR). */
export const METHANE: Liquid = { g: 1.35, tension: 3.2e-5, n: 1.29, push: 9.9 };

export interface Sea { U: number; kp: number; Hs: number; mss: number; liquid: Liquid; k: Float64Array; cum: Float64Array; short: number }
/** Omnidirectional slope spectrum k^2 S(k) dk per ln k: a fully grown gravity part (Pierson-Moskowitz in wavenumber),
 *  and a short-wave part scaled so that Earth's total is Cox and Munk's 0.003 + 0.00512 U. */
export function makeSea(U: number, liquid: Liquid): Sea {
  const g = liquid.g, kp = g * (0.877 / U) ** 2, n = 160, lo = Math.log(kp / 6), km = Math.sqrt(g / liquid.tension), hi = Math.log(km * 6);
  const k = new Float64Array(n), long = new Float64Array(n), high = new Float64Array(n);
  let m0 = 0, a = 0, b = 0; const d = (hi - lo) / (n - 1);
  for (let i = 0; i < n; i++) {
    const x = Math.exp(lo + i * d); k[i] = x;
    const grav = 0.0081 / 2 * Math.exp(-0.74 * (g / (x * U * U)) ** 2);        // slope variance per ln k; alpha = 0.0081
    const keep = Math.exp(-((x / (12 * kp)) ** 0.5) * 0.35);
    long[i] = grav * keep;
    high[i] = grav * (1 - keep) * (1 + 3.2 * Math.exp(-((Math.log(x / km) / 1.1) ** 2))) * Math.exp(-((x / (4 * km)) ** 2));
    m0 += grav / (x * x) * d; a += long[i]! * d; b += high[i]! * d;
  }
  const eq = U * Math.sqrt(liquid.push), total = eq < threshold(liquid) ? 0.0005 : 0.003 + 0.00512 * eq, short = Math.max(0.05, (total - a) / b), cum = new Float64Array(n);
  let s = 0; for (let i = n - 1; i >= 0; i--) { s += (long[i]! + short * high[i]!) * d; cum[i] = s; }
  return { U, kp, Hs: 4 * Math.sqrt(m0), mss: s, liquid, k, cum, short };
}
/** Wind (Earth-equivalent push) below which the surface stays slick. */
const threshold = (l: Liquid) => (l === WATER ? 0.9 : 1.3);
/** Slope variance of waves with wavenumber above k. */
export function above(s: Sea, k: number): number {
  const f = clamp((Math.log(k) - Math.log(s.k[0]!)) / (Math.log(s.k[159]!) - Math.log(s.k[0]!)) * 159, 0, 158.999), i = f | 0;
  return s.cum[i]! + (s.cum[i + 1]! - s.cum[i]!) * (f - i);
}
/** Foam share of the area. */
export const foamShare = (U: number) => (U < 3.7 ? 0 : Math.min(1, 3.84e-6 * U ** 3.41));

export interface Wave { kx: number; ky: number; k: number; a: number; w: number; ph: number }
/** Drawn waves: random phases, wavenumbers even in ln k, directions spread about the wind (axis x). */
export function waves(s: Sea, seed: number, count = 90, shortest = 0.05): Wave[] {
  const r = new Rand(seed), out: Wave[] = [], l0 = Math.log(s.kp * 0.55), l1 = Math.log(2 * Math.PI / shortest);
  for (let i = 0; i < count; i++) {
    const a = Math.exp(l0 + (l1 - l0) * i / count), b = Math.exp(l0 + (l1 - l0) * (i + 1) / count), k = Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * r.u());
    const v = above(s, a) - above(s, b), spread = clamp(0.35 + 0.16 * Math.log(k / s.kp), 0.35, 0.95), th = spread * r.n();
    out.push({ kx: k * Math.cos(th), ky: k * Math.sin(th), k, a: Math.sqrt(2 * v) / k, w: Math.sqrt(s.liquid.g * k + s.liquid.tension * k ** 3), ph: 2 * Math.PI * r.u() });
  }
  return out;
}
/** Surface at (x, y), time t, for pixels of size fp. Second-order crests. sx, sy slopes; left: slope variance not drawn. */
export const at = { h: 0, sx: 0, sy: 0, left: 0, crest: 0 };
export function surface(ws: Wave[], s: Sea, x: number, y: number, t: number, fp: number): void {
  let h = 0, sx = 0, sy = 0, drawn = 0, c2 = 0, cv = 0;
  for (const w of ws) {
    const f = shown(2 * Math.PI / w.k, fp); if (f <= 0) break;
    const p = w.kx * x + w.ky * y - w.w * t + w.ph, c = Math.cos(p), n = Math.sin(p), a = f * w.a, e = 0.5 * w.k * a;
    h += a * (c + e * (2 * c * c - 1)); const d = -a * (n + 4 * e * n * c); sx += w.kx * d; sy += w.ky * d;
    drawn += 0.5 * (a * w.k) ** 2; const q = a * w.k; c2 += q * c; cv += q * q / 2;
  }
  at.h = h; at.sx = sx; at.sy = sy; at.left = Math.max(s.mss - drawn, 0.0003); at.crest = cv > 0 ? c2 / Math.sqrt(cv) : 0;
}
/** Foam cover at a place: a unit-normal field (crest steepness and streaks) cut where its tail holds the measured share.
 *  Unresolved parts widen the cut, so the mean stays the same at every distance. */
export function foam(share: number, x: number, y: number, fp: number, drawnShare: number): number {
  if (share <= 0) return 0;
  const z = normalQuantile(1 - share), v = drawnShare * 0.6, m = 0.4;
  const a = shown(9, fp), b = shown(0.8, fp), n1 = a > 0 ? noise(x / 5, y / 14, 0.5, 71) : 0, n2 = b > 0 ? noise(x / 0.55, y / 0.75, 3.5, 72) : 0;
  const cv = at.crest * Math.sqrt(v) + Math.sqrt(m) * (0.8 * a * n1 + 0.6 * b * n2), seen = v + m * (0.64 * a * a + 0.36 * b * b), rest = Math.sqrt(Math.max(1 - seen, 0.004));
  return normalCdf((cv - z) / rest);
}
/** Fresnel reflectance, unpolarised. */
export function fresnel(c: number, n: number): number {
  c = clamp(c, 0, 1); const g2 = n * n - 1 + c * c, g = Math.sqrt(g2), a = (g - c) / (g + c), b = (c * (g + c) - 1) / (c * (g - c) + 1);
  return 0.5 * a * a * (1 + b * b);
}
/** Cox-Munk glint: radiance over (irradiance facing the sun), for slopes (zx, zy) that mirror it, variances vx, vy. */
export function glint(zx: number, zy: number, vx: number, vy: number, cosHalf: number, muV: number, n: number): number {
  const p = Math.exp(-0.5 * (zx * zx / vx + zy * zy / vy)) / (2 * Math.PI * Math.sqrt(vx * vy)), c2 = 1 / (1 + zx * zx + zy * zy);
  return fresnel(cosHalf, n) * p / (4 * Math.max(muV, 0.02) * c2 * c2);
}
// ---- colour of the water itself
const AL = [0.40, 0.42, 0.44, 0.46, 0.48, 0.50, 0.52, 0.55, 0.58, 0.60, 0.62, 0.65, 0.69, 0.75];
const AW = [0.0066, 0.0045, 0.0064, 0.0098, 0.0127, 0.0204, 0.0409, 0.0565, 0.0896, 0.2224, 0.2755, 0.340, 0.516, 2.6];
/** Absorption and backscatter per metre at wavelength um, for pigment C in mg/m3. Pope and Fry 1997 and Morel-type terms, PRIOR. */
export function waterOptics(um: number, C: number): { a: number; bb: number } {
  let i = 0; while (i < AL.length - 2 && um > AL[i + 1]!) i++;
  const a0 = AW[i]! + (AW[i + 1]! - AW[i]!) * clamp((um - AL[i]!) / (AL[i + 1]! - AL[i]!), 0, 1);
  const pig = Math.exp(-(((um - 0.44) / 0.045) ** 2)) + 0.45 * Math.exp(-(((um - 0.675) / 0.012) ** 2)) + 0.18;
  const ap = 0.05 * C ** 0.65 * pig, ay = 0.2 * 0.05 * C ** 0.65 * Math.exp(-14 * (um - 0.44));
  return { a: a0 + ap + ay, bb: 0.5 * 0.0029 * (0.5 / um) ** 4.3 + 0.012 * 0.3 * C ** 0.62 * (0.55 / um) };
}
/** Diffuse reflectance just above the water, with a bottom of reflectance rb at depth z m. */
export function waterColour(um: number, C: number, z: number, rb: number): number {
  const { a, bb } = waterOptics(um, C), deep = 0.33 * bb / (a + bb), K = 1.15 * (a + bb), R = deep + (rb - deep) * Math.exp(-2.2 * K * Math.max(z, 0));
  return 0.52 * R / (1 - 0.48 * R);
}
void smooth; export type { V3 };
