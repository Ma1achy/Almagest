// Skies for the ground views: the plain atmosphere of makers/land/planet-surfaces/air.ts in cd/m2, and seeded stars with a galaxy band.
import { Air, type AirKind } from '../planet-surfaces/air.ts';
import { cie, planck } from '../planet-surfaces/materials.ts';
import { xyzTo2020, spectrum } from './thermal.ts';
import { fbm, sat, shared } from './fast.ts';
const NX = 256, NY = 128;
export interface Dome { tab: Float32Array; sun: number[]; dir: number[]; amb: number[] }
const UM = [0.41, 0.45, 0.49, 0.53, 0.57, 0.61, 0.65, 0.69];
/** Sky seen from the ground; sun height in degrees. Sunlight as a 5772 K black body scaled to 1361 W/m2. Kind defaults to clear air like Earth's. */
export function dome(elev: number, az: number, kind?: AirKind, flux = 1361, Tstar = 5772): Dome {
  const R = 6.371e6, k: AirKind = kind ?? { top: 80e3, ray: 1.16e-5, hr: 8000, mie: 9e-6, hm: 1300, mieSlope: 1, ssa: () => 0.94, g: 0.76, ozone: 1.9e-6, ground: 0.08 }, A = new Air(k, R, UM), om = flux / (5.670374e-8 * Tstar ** 4), S = UM.map(l => planck(l, Tstar) * Math.PI * om), e = elev * Math.PI / 180, dir = [Math.cos(e) * Math.sin(az), Math.cos(e) * Math.cos(az), Math.sin(e)], tab = shared(NX * NY * 3), L = new Float64Array(8), T = new Float64Array(8);
  const toRgb = (v: ArrayLike<number>) => { let X = 0, Y = 0, Z = 0; for (let i = 0; i < 8; i++) for (let q = 0; q < 8; q++) { const c = cie(UM[i]! - 0.02 + 0.04 * (q + 0.5) / 8), w = v[i]! * S[i]! * 0.005 * 683; X += c[0] * w; Y += c[1] * w; Z += c[2] * w; } return xyzTo2020(X, Y, Z); };
  const amb = [0, 0, 0]; let W = 0; for (let j = 0; j < NY; j++) { const z = ((j + 0.5) / NY) ** 2; for (let i = 0; i < NX; i++) { const a = (i + 0.5) / NX * 2 * Math.PI, w = Math.sqrt(1 - z * z); A.segment([0, 0, R + 800], [w * Math.sin(a), w * Math.cos(a), z], 0, 1e9, dir as [number, number, number], L, T, 24); const c = toRgb(L); for (let q = 0; q < 3; q++) { tab[(j * NX + i) * 3 + q] = Math.max(0, c[q]!); amb[q]! += Math.max(0, c[q]!) * z * (2 * (j + 0.5) / NY); } W += 2 * (j + 0.5) / NY; } }
  A.sun(R + 800, dir[2]!, T); return { tab, sun: toRgb(T).map(x => Math.max(0, x)), dir, amb: amb.map(x => x / W * 2) };       // amb: mean radiance over the dome, weighted by height
}
export function skyAt(D: Dome, d: number[], o: Float32Array, k = 1): void { let a = Math.atan2(d[0]!, d[1]!) / (2 * Math.PI) * NX - 0.5; if (a < 0) a += NX; const v = Math.min(Math.max(Math.sqrt(sat(d[2]!)) * NY - 0.5, 0), NY - 1.001), i = Math.floor(a), j = v | 0, f = a - i, g = v - j, i1 = (i + 1) % NX, i0 = i % NX; for (let q = 0; q < 3; q++) o[q]! += k * ((D.tab[(j * NX + i0) * 3 + q]! * (1 - f) + D.tab[(j * NX + i1) * 3 + q]! * f) * (1 - g) + (D.tab[((j + 1) * NX + i0) * 3 + q]! * (1 - f) + D.tab[((j + 1) * NX + i1) * 3 + q]! * f) * g); }
/** Unresolved stars and airglow, cd/m2: a night sky of about 2e-4 to 1e-3 (PRIOR). */
export function galaxy(d: number[], o: Float32Array, k = 1): void {
  const b = d[0]! * 0.42 + d[1]! * 0.38 + d[2]! * -0.82, x = d[0]! * 0.9 - d[1]! * 0.1, w = 0.13 + 0.09 * x, dust = sat(0.5 + 2.2 * fbm(d[0]!, d[1]!, d[2]!, 0.35, 6, 0.6, 0.004)) * Math.exp(-((b / 0.055) ** 2)), band = Math.exp(-((b / w) ** 2)) * (0.6 + 0.55 * x) * (0.75 + 0.6 * fbm(d[0]! + 3, d[1]!, d[2]!, 0.2, 5, 0.6, 0.004)) * (1 - 0.8 * dust), v = k * (2.2e-4 + 9e-4 * Math.max(0, band)); o[0]! += v * 1.03; o[1]! += v; o[2]! += v * 0.98;
}
/** Seeded stars as [x, y, z, r, g, b] with illuminance in lux. Counts rise 10^(0.5 m). */
export function stars(n = 26000, mmax = 9): Float32Array { const S = new Float32Array(n * 6); let s = 77; const u = () => { s = Math.imul(s, 0x2c9277b5) + 0x3c6ef35f | 0; let h = s; h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x4cf5ad43); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const cols = [3400, 4200, 5200, 6200, 8000, 11000, 18000].map(T => { const c = spectrum(l => planck(l, T)); return c.map(x => x / c[1]!); });
  for (let i = 0; i < n; i++) { const z = 2 * u() - 1, a = 2 * Math.PI * u(), r = Math.sqrt(1 - z * z), m = mmax + Math.log10(1 - u() * 0.99999) / 0.5, E = 2.54e-6 * 10 ** (-0.4 * m), c = cols[Math.min(6, Math.floor(u() * 7))]!; S.set([r * Math.cos(a), r * Math.sin(a), z, E * c[0]!, E, E * c[2]!], i * 6); } return S; }
