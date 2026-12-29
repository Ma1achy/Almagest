// Reflectance spectra, Planck light, eye colours, and how light leaves rough ground.
import { type V3, clamp, dot, sat } from './core.ts';

/** Wavelengths of the tables, micron. */
const L = [0.35, 0.42, 0.48, 0.55, 0.62, 0.68, 0.75, 0.86, 1.03, 1.25, 1.65, 2.2];
/** Reflectance typed from memory of library spectra (PRIOR); scale set where a measured albedo is known. */
export const SPECTRA = {
  highland: [0.115, 0.155, 0.178, 0.203, 0.226, 0.242, 0.258, 0.278, 0.300, 0.335, 0.395, 0.440],
  mare:     [0.055, 0.070, 0.080, 0.090, 0.099, 0.106, 0.112, 0.116, 0.120, 0.137, 0.162, 0.180],
  fresh:    [0.200, 0.255, 0.285, 0.315, 0.340, 0.355, 0.370, 0.372, 0.365, 0.410, 0.460, 0.490],
  marsDust: [0.058, 0.071, 0.088, 0.132, 0.222, 0.276, 0.310, 0.355, 0.370, 0.385, 0.395, 0.390],
  marsRock: [0.052, 0.063, 0.074, 0.092, 0.118, 0.131, 0.140, 0.145, 0.138, 0.145, 0.150, 0.145],
  marsSand: [0.035, 0.043, 0.052, 0.068, 0.088, 0.098, 0.104, 0.100, 0.095, 0.102, 0.110, 0.108],
  basalt:   [0.045, 0.050, 0.055, 0.060, 0.064, 0.067, 0.070, 0.072, 0.074, 0.080, 0.088, 0.090],
  granite:  [0.140, 0.190, 0.220, 0.255, 0.285, 0.300, 0.312, 0.325, 0.335, 0.350, 0.365, 0.340],
  limestone:[0.170, 0.230, 0.270, 0.320, 0.360, 0.380, 0.395, 0.410, 0.420, 0.440, 0.450, 0.400],
  gravel:   [0.120, 0.150, 0.175, 0.205, 0.230, 0.242, 0.250, 0.262, 0.272, 0.285, 0.300, 0.280],
  redRock:  [0.055, 0.075, 0.095, 0.150, 0.250, 0.290, 0.315, 0.320, 0.330, 0.360, 0.390, 0.360],
  shale:    [0.085, 0.105, 0.120, 0.138, 0.150, 0.156, 0.162, 0.170, 0.178, 0.190, 0.205, 0.190],
  soil:     [0.045, 0.062, 0.080, 0.115, 0.160, 0.190, 0.220, 0.265, 0.310, 0.350, 0.390, 0.340],
  sand:     [0.085, 0.130, 0.180, 0.270, 0.385, 0.435, 0.470, 0.500, 0.530, 0.560, 0.590, 0.560],
  grass:    [0.022, 0.030, 0.036, 0.078, 0.052, 0.042, 0.240, 0.380, 0.420, 0.400, 0.260, 0.130],
  dryGrass: [0.050, 0.075, 0.105, 0.165, 0.215, 0.240, 0.300, 0.360, 0.400, 0.420, 0.370, 0.250],
  forest:   [0.012, 0.018, 0.021, 0.043, 0.028, 0.023, 0.170, 0.300, 0.330, 0.310, 0.170, 0.075],
  snow:     [0.960, 0.970, 0.975, 0.970, 0.955, 0.940, 0.915, 0.860, 0.720, 0.520, 0.120, 0.110],
  salt:     [0.440, 0.540, 0.600, 0.650, 0.680, 0.695, 0.705, 0.715, 0.720, 0.690, 0.600, 0.450],
  oldSnow:  [0.780, 0.820, 0.840, 0.830, 0.800, 0.770, 0.720, 0.620, 0.420, 0.260, 0.040, 0.030],
  blueIce:  [0.560, 0.620, 0.640, 0.590, 0.480, 0.400, 0.300, 0.180, 0.060, 0.030, 0.010, 0.010],
  seaIce:   [0.700, 0.750, 0.770, 0.750, 0.700, 0.640, 0.560, 0.430, 0.250, 0.120, 0.040, 0.030],
  oldIce:   [0.560, 0.690, 0.760, 0.800, 0.820, 0.825, 0.820, 0.790, 0.680, 0.560, 0.280, 0.240],
  stain:    [0.085, 0.130, 0.180, 0.250, 0.345, 0.390, 0.415, 0.480, 0.420, 0.340, 0.180, 0.150],
  lavaRock: [0.035, 0.038, 0.041, 0.044, 0.047, 0.049, 0.051, 0.053, 0.055, 0.060, 0.066, 0.068],
  ash:      [0.090, 0.150, 0.235, 0.330, 0.370, 0.385, 0.395, 0.400, 0.405, 0.410, 0.415, 0.410],
  co2Ice:   [0.420, 0.500, 0.560, 0.640, 0.720, 0.740, 0.750, 0.745, 0.720, 0.690, 0.600, 0.520],
  foam:     [0.500, 0.550, 0.560, 0.550, 0.530, 0.500, 0.450, 0.380, 0.250, 0.200, 0.080, 0.060],
} as const;
export type Material = keyof typeof SPECTRA;
export function sample(t: readonly number[], um: number): number {
  if (um <= L[0]!) return t[0]!; if (um >= L[11]!) return t[11]!;
  let i = 0; while (um > L[i + 1]!) i++;
  return t[i]! + (t[i + 1]! - t[i]!) * (um - L[i]!) / (L[i + 1]! - L[i]!);
}

/** Planck radiance, W m-2 sr-1 um-1. */
export const planck = (um: number, T: number) => (T < 2 ? 0 : 1.191043e8 / (um ** 5 * Math.expm1(14387.77 / (um * T))));
export const SIGMA = 5.670374e-8;

// Eye response: the multi-lobe fits of Wyman, Sloan and Shirley 2013 (PRIOR), and linear sRGB from XYZ.
const lobe = (x: number, m: number, a: number, b: number) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
export function cie(um: number): V3 {
  const x = um * 1000;
  return [1.056 * lobe(x, 599.8, 0.0264, 0.0323) + 0.362 * lobe(x, 442.0, 0.0624, 0.0374) - 0.065 * lobe(x, 501.1, 0.0490, 0.0382),
    0.821 * lobe(x, 568.8, 0.0213, 0.0247) + 0.286 * lobe(x, 530.9, 0.0613, 0.0322), 1.217 * lobe(x, 437.0, 0.0845, 0.0278) + 0.681 * lobe(x, 459.0, 0.0385, 0.0725)];
}
const toRgb = ([x, y, z]: V3): V3 => [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z];
/** Ten samples across the visible, and the matrix from radiance there to linear sRGB with this light shown white. */
export const VISIBLE = [0.400, 0.430, 0.460, 0.490, 0.520, 0.550, 0.580, 0.610, 0.645, 0.690];
export function eye(white: (um: number) => number): Float64Array {
  const n = VISIBLE.length, M = new Float64Array(3 * n), W: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = i ? (VISIBLE[i - 1]! + VISIBLE[i]!) / 2 : 0.38, b = i < n - 1 ? (VISIBLE[i]! + VISIBLE[i + 1]!) / 2 : 0.73, s: V3 = [0, 0, 0];
    for (let k = 0; k < 16; k++) { const c = cie(a + (b - a) * (k + 0.5) / 16); for (let j = 0; j < 3; j++) s[j]! += c[j]! * (b - a) / 16; }
    const r = toRgb(s); for (let j = 0; j < 3; j++) { M[j * n + i] = r[j]!; W[j]! += r[j]! * white(VISIBLE[i]!); }
  }
  for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) M[j * n + i]! /= W[j]!;
  return M;
}

// ---- how ground reflects. All return radiance over irradiance on a surface facing the light, times pi.
/** Hapke's law for soil: w single scattering, backward lobe, surge B0 and width hs. mu0, mu cosines, g phase angle.
 *  Form after Hapke 1981-2002, from memory. Checked: reciprocity, and the lunar phase curve in the tests. */
const H = (x: number, w: number) => (1 + 2 * x) / (1 + 2 * x * Math.sqrt(1 - w));
export function hapke(w: number, mu0: number, mu: number, g: number, B0 = 1.6, hs = 0.06, b = 0.24, c = 0.45): number {
  const cg = Math.cos(g), b2 = b * b;
  const P = (1 + c) / 2 * (1 - b2) / (1 - 2 * b * cg + b2) ** 1.5 + (1 - c) / 2 * (1 - b2) / (1 + 2 * b * cg + b2) ** 1.5;
  const B = B0 / (1 + Math.tan(Math.min(g, 3.1) / 2) / hs);
  return w / 4 * mu0 / (mu0 + mu + 1e-6) * ((1 + B) * P + H(mu0, w) * H(mu, w) - 1);
}
/** Single-scattering share that gives normal albedo-like reflectance r at 30 degrees (i = 30, e = 0). Newton by bisection. */
export function hapkeW(r: number): number {
  let a = 0, b = 0.9999;
  for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (hapke(m, 0.866, 1, 0.5236) / 0.866 < r) a = m; else b = m; }
  return (a + b) / 2;
}
const WT = Float64Array.from({ length: 257 }, (_, i) => hapkeW(i / 256));
export const hapkeWFast = (r: number) => { const x = clamp(r, 0, 0.999) * 256, i = x | 0; return WT[i]! + (WT[i + 1]! - WT[i]!) * (x - i); };

/** Share of a rough surface seen at slope cotangent; Smith's function for normally distributed slopes. */
export function lambda(cos: number, sigma: number): number {
  if (cos >= 0.9999 || sigma < 1e-4) return 0;
  const a = Math.max(cos, 1e-4) / (sigma * Math.SQRT2 * Math.sqrt(1 - Math.min(cos * cos, 0.99999)));
  return a > 1.6 ? 0 : (1 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a);   // Walter et al. 2007 fit, PRIOR
}
const Q = [-1.7320508, 0, 1.7320508], QW = [1 / 6, 2 / 3, 1 / 6];
/** Mean over slopes too small to draw: `law(mu0, mu)` is a flat facet's radiance factor. n mean normal, var slope variance per axis. */
export function rough(n: V3, t: V3, b: V3, l: V3, v: V3, sigma2: number, law: (mu0: number, mu: number) => number): number {
  const ml = dot(n, l), mv = Math.max(dot(n, v), 0.02);
  if (sigma2 < 4e-4) return ml > 0 ? law(ml, mv) : 0;
  const s = Math.sqrt(Math.min(sigma2, 0.6)), lt = dot(t, l), lb = dot(b, l), vt = dot(t, v), vb = dot(b, v);
  let sum = 0, seen = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const x = Q[i]! * s, y = Q[j]! * s, k = 1 / Math.sqrt(1 + x * x + y * y), fl = (ml - x * lt - y * lb) * k, fv = (mv - x * vt - y * vb) * k, w = QW[i]! * QW[j]!;
    if (fv <= 0) continue;
    const area = w * fv / k; seen += area;                                // facets count by the area they show
    if (fl > 0) sum += area * law(fl, fv);
  }
  if (seen <= 0) return 0;
  const cl = Math.max(ml, 0.0);
  return sum / seen * (1 / (1 + lambda(Math.max(cl, 0.01), s)));          // facets in shadow of their neighbours
}
export const lambert = (mu0: number) => mu0;
export { sat };
