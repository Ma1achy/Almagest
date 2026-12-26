import { crustOf } from './crust';
import type { Inventory } from '../../../universe/elements';
// Spectra of minerals and what the eye makes of a mixture. Ten visible bands.
type V3 = [number, number, number];
// Eye response: the multi-lobe fits of Wyman, Sloan and Shirley 2013 (PRIOR), and linear sRGB from XYZ.
const lobe = (x: number, m: number, a: number, b: number) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
export function cie(um: number): V3 {
  const x = um * 1000;
  return [1.056 * lobe(x, 599.8, 0.0264, 0.0323) + 0.362 * lobe(x, 442.0, 0.0624, 0.0374) - 0.065 * lobe(x, 501.1, 0.0490, 0.0382),
    0.821 * lobe(x, 568.8, 0.0213, 0.0247) + 0.286 * lobe(x, 530.9, 0.0613, 0.0322), 1.217 * lobe(x, 437.0, 0.0845, 0.0278) + 0.681 * lobe(x, 459.0, 0.0385, 0.0725)];
}
const srgb = ([x, y, z]: V3): V3 => [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z];
/** Ten samples across the visible, and the matrix from radiance there to linear sRGB with this light shown white. */
export const VISIBLE = [0.400, 0.430, 0.460, 0.490, 0.520, 0.550, 0.580, 0.610, 0.645, 0.690];
export function eye(white: (um: number) => number): Float64Array {
  const n = VISIBLE.length, M = new Float64Array(3 * n), W: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = i ? (VISIBLE[i - 1]! + VISIBLE[i]!) / 2 : 0.38, b = i < n - 1 ? (VISIBLE[i]! + VISIBLE[i + 1]!) / 2 : 0.73, s: V3 = [0, 0, 0];
    for (let k = 0; k < 16; k++) { const c = cie(a + (b - a) * (k + 0.5) / 16); for (let j = 0; j < 3; j++) s[j]! += c[j]! * (b - a) / 16; }
    const r = srgb(s); for (let j = 0; j < 3; j++) { M[j * n + i] = r[j]!; W[j]! += r[j]! * white(VISIBLE[i]!); }
  }
  for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) M[j * n + i]! /= W[j]!;
  return M;
}

export type RGB = [number, number, number];
export const NB = VISIBLE.length, M = eye(() => 1);
export const toRgb = (f: (um: number) => number): RGB => { const o: RGB = [0, 0, 0]; for (let j = 0; j < 3; j++) for (let i = 0; i < NB; i++) o[j]! += M[j * NB + i]! * f(VISIBLE[i]!); return o.map(v => Math.max(v, 0.0005)) as RGB; };
export const at7 = (t: readonly number[], um: number) => { const x = Math.min(5.999, Math.max(0, (um - 0.4) / 0.05)), i = x | 0; return t[i]! + (t[i + 1]! - t[i]!) * (x - i); };
/** Reflectance of a clean surface of medium grains, 400 to 700 nm in steps of 50. Typed from memory of library spectra (PRIOR); names follow planet-elements/minerals.ts where it has them. */
export const MINERAL = {
  quartz: [0.40, 0.42, 0.43, 0.44, 0.45, 0.45, 0.46], orthoclase: [0.36, 0.42, 0.47, 0.52, 0.58, 0.60, 0.61], albite: [0.56, 0.60, 0.62, 0.64, 0.65, 0.65, 0.66], biotite: [0.035, 0.037, 0.040, 0.044, 0.048, 0.050, 0.052], muscovite: [0.42, 0.48, 0.52, 0.55, 0.56, 0.56, 0.56],
  augite: [0.055, 0.060, 0.070, 0.080, 0.078, 0.072, 0.072], forsterite: [0.16, 0.20, 0.27, 0.34, 0.31, 0.27, 0.26], magnetite: [0.04, 0.04, 0.042, 0.042, 0.043, 0.044, 0.045], volcanicGlass: [0.030, 0.031, 0.032, 0.033, 0.034, 0.034, 0.035],
  haematite: [0.030, 0.032, 0.038, 0.060, 0.155, 0.215, 0.240], goethite: [0.040, 0.055, 0.100, 0.200, 0.300, 0.330, 0.370], clay: [0.42, 0.50, 0.56, 0.61, 0.64, 0.66, 0.67], illite: [0.20, 0.25, 0.30, 0.35, 0.385, 0.40, 0.41], chlorite: [0.10, 0.13, 0.165, 0.185, 0.175, 0.165, 0.165],
  calcite: [0.68, 0.74, 0.78, 0.80, 0.82, 0.83, 0.83], dolomite: [0.55, 0.60, 0.64, 0.67, 0.69, 0.70, 0.70], chalk: [0.76, 0.81, 0.84, 0.86, 0.875, 0.88, 0.885], halite: [0.72, 0.76, 0.78, 0.80, 0.81, 0.81, 0.81], gypsum: [0.80, 0.83, 0.85, 0.86, 0.865, 0.87, 0.87], graphite: [0.05, 0.05, 0.051, 0.052, 0.053, 0.054, 0.055],
  opal: [0.62, 0.68, 0.72, 0.745, 0.76, 0.77, 0.775], sulphur: [0.075, 0.13, 0.52, 0.74, 0.80, 0.82, 0.83], pyrite: [0.05, 0.055, 0.065, 0.075, 0.08, 0.085, 0.09], humus: [0.018, 0.021, 0.025, 0.031, 0.040, 0.050, 0.062], manganese: [0.030, 0.031, 0.032, 0.034, 0.037, 0.040, 0.043],
  snow: [0.965, 0.975, 0.975, 0.97, 0.96, 0.945, 0.92], ice: [0.55, 0.62, 0.62, 0.57, 0.47, 0.40, 0.32], tholin: [0.03, 0.05, 0.10, 0.20, 0.32, 0.41, 0.47], redSulphur: [0.03, 0.04, 0.08, 0.24, 0.50, 0.58, 0.60], so2Ice: [0.60, 0.78, 0.84, 0.86, 0.87, 0.87, 0.87], n2Ice: [0.80, 0.86, 0.89, 0.91, 0.92, 0.92, 0.92],
  // living mats: reflectance shaped by what each pigment takes out. Carotenoid 450-510; chlorophyll 430 and 675; phycocyanin 620; bacteriochlorophyll 740 lies outside.
  matYellow: [0.10, 0.12, 0.24, 0.42, 0.50, 0.50, 0.49], matOrange: [0.050, 0.055, 0.085, 0.180, 0.335, 0.37, 0.35], matRust: [0.035, 0.040, 0.055, 0.085, 0.155, 0.185, 0.18], matBrown: [0.030, 0.034, 0.044, 0.060, 0.082, 0.092, 0.095], matGreen: [0.030, 0.036, 0.060, 0.105, 0.080, 0.060, 0.072],
  moss: [0.018, 0.022, 0.032, 0.072, 0.056, 0.040, 0.10], sphagnumRed: [0.030, 0.034, 0.040, 0.058, 0.120, 0.14, 0.18], dryGrass: [0.07, 0.10, 0.145, 0.20, 0.25, 0.28, 0.31], grass: [0.024, 0.030, 0.042, 0.088, 0.062, 0.045, 0.13], lichenGrey: [0.17, 0.21, 0.26, 0.31, 0.32, 0.31, 0.33], lichenOrange: [0.035, 0.045, 0.10, 0.26, 0.45, 0.48, 0.50], lichenBlack: [0.03, 0.032, 0.036, 0.040, 0.043, 0.046, 0.055], lichenGreen: [0.10, 0.17, 0.30, 0.37, 0.36, 0.32, 0.33],
  wood: [0.22, 0.26, 0.30, 0.34, 0.37, 0.39, 0.41],
} as const;
export type Mineral = keyof typeof MINERAL;
const ks = (r: number) => (1 - r) ** 2 / (2 * r), unks = (k: number) => 1 + k - Math.sqrt(k * k + 2 * k);
/** Colour of a mixture of fine grains (Kubelka-Munk, absorption adds by share). size: grain width over that of the library sample; large grains drink more light (absorption as its square root, a usual rule). */
export const blend = (m: Partial<Record<Mineral, number>>, size = 1): RGB => { const k = Object.entries(m) as [Mineral, number][], sum = k.reduce((a, b) => a + b[1], 0); return toRgb(um => unks(k.reduce((a, [n, w]) => a + w / sum * ks(at7(MINERAL[n], um)), 0) * Math.sqrt(size))); };

export function parentRock(crust: Inventory | undefined, stone: Partial<Record<Mineral, number>>) {
  const rock = crust && crustOf(crust);
  return blend(rock ? rock.minerals : stone, 1.6);
}
