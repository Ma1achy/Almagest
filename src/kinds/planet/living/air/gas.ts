import { vapourKgM2, vapourScaleM } from './column';
/**
 * What gases and drops do to light of any wavelength: depths of a whole column straight down, smoothed over the lines within a band. Round
 * numbers typed from memory of standard spectra (PRIOR), good to a factor of two in the bands and windows; a mean over lines lets the
 * strongest saturate, so a column grows as its 0.6th power there. Not in it: gases pressing on each other (thick air without water is too clear beyond 5 um).
 */
import type { Planet } from '../record';
import { wet } from '../record';

type Table = readonly (readonly [um: number, depth: number])[];
/** Of 20 kg m-2 of vapour. */
const VAPOUR: Table = [[0.55, 1e-4], [0.68, 0.004], [0.72, 0.05], [0.76, 0.004], [0.82, 0.06], [0.87, 0.003], [0.94, 0.5], [1.03, 0.004], [1.13, 0.7], [1.24, 0.02], [1.38, 5], [1.55, 0.04], [1.65, 0.02], [1.87, 8], [2.1, 0.06], [2.22, 0.03], [2.45, 1], [2.7, 20], [3.2, 1.5], [3.7, 0.12], [4, 0.1], [4.6, 0.4], [5.2, 2.5], [6.3, 30], [7.5, 6], [8.5, 0.6], [10, 0.28], [11, 0.27], [12, 0.42], [14, 0.9], [18, 2.5], [22, 6], [30, 20], [60, 150], [200, 200], [330, 15], [450, 6], [870, 0.8], [1300, 0.25], [1640, 1.2], [2000, 0.2], [3300, 0.09], [9000, 0.02], [13500, 0.07], [2e4, 0.008], [6e4, 0.001], [1e6, 1e-6]];
/** Of 6 kg m-2 of carbon dioxide, as the Earth had it in 2000. */
const CARBON: Table = [[0.75, 1e-9], [1.0, 1e-7], [1.3, 1e-5], [1.43, 0.02], [1.5, 0.001], [1.6, 0.03], [1.7, 1e-4], [1.95, 0.4], [2.01, 0.9], [2.1, 0.01], [2.4, 1e-3], [2.7, 6], [2.85, 0.1], [3.5, 1e-3], [4.15, 1], [4.26, 80], [4.45, 0.6], [4.8, 0.08], [5.2, 0.02], [7, 0.001], [9.4, 0.06], [10.4, 0.05], [11.5, 0.01], [13, 0.8], [14, 6], [15, 50], [16, 6], [17.2, 0.8], [19, 0.02], [30, 1e-4], [1e6, 1e-9]];
const OZONE: Table = [[0.2, 3], [0.255, 90], [0.29, 11], [0.31, 0.9], [0.33, 0.06], [0.35, 0.002], [0.45, 0.003], [0.52, 0.018], [0.6, 0.042], [0.66, 0.018], [0.75, 0.002], [0.85, 1e-4], [4.5, 1e-4], [4.75, 0.03], [5, 1e-4], [8.8, 0.01], [9.3, 0.35], [9.6, 1.1], [10, 0.2], [10.5, 0.002], [1e6, 1e-9]];
const OXYGEN: Table = [[0.15, 1e4], [0.18, 100], [0.2, 0.4], [0.24, 0.02], [0.68, 1e-4], [0.688, 0.08], [0.7, 1e-4], [0.755, 1e-4], [0.763, 0.4], [0.772, 1e-4], [1.24, 1e-4], [1.27, 0.05], [1.3, 1e-4], [2000, 1e-3], [2530, 1.5], [3000, 0.02], [4200, 0.2], [5000, 20], [6000, 0.3], [9000, 0.01], [1e5, 0.003], [1e6, 1e-5]];
/** Of 1 kg m-2 of methane. */
const METHANE: Table = [[0.6, 1e-5], [0.73, 0.004], [0.89, 0.05], [1.0, 0.03], [1.17, 0.2], [1.3, 0.02], [1.4, 0.7], [1.55, 0.02], [1.7, 1.2], [2, 0.03], [2.3, 3], [2.6, 0.3], [3.3, 40], [3.8, 0.3], [5, 0.01], [7.6, 15], [8.5, 0.2], [10, 1e-3], [1e6, 1e-9]];

/** Straight between the points in the logarithms; ends hold. */
export function depthAt(t: Table, um: number): number {
  if (um <= t[0]![0]) return t[0]![1];
  const i = t.findIndex(p => p[0] >= um);
  if (i < 0) return t[t.length - 1]![1];
  const [a, b] = [t[i - 1]!, t[i]!], x = Math.log(um / a[0]) / Math.log(b[0] / a[0]);
  return Math.exp(Math.log(a[1]) + x * Math.log(b[1] / a[1]));
}
const grown = (depth: number, column: number) => depth * (depth > 0.5 ? column ** 0.6 : column ** (1 - 0.4 * Math.min(depth / 0.5, 1)));

/** Warmth of the air at a height, K: falls by the lapse to a floor. */
export const airWarmth = (p: Planet, lapse: number, hM: number) => Math.max(p.warmth - lapse * Math.max(hM, 0), 0.74 * p.warmth);
/** Light taken by the gases a metre at a height, at a wavelength where the air is. `scale`: of the air's density, m. */
export function takenAt(p: Planet, scale: number, hM: number, um: number): number {
  const column = p.pressure / p.gravity, share = (g: number, molar: number) => column * g * molar / 28.97, thin = Math.exp(-hM / scale);
  let k = 0;
  if (wet(p)) { const v = vapourKgM2(p) / 20, H = vapourScaleM(scale); k += grown(depthAt(VAPOUR, um), v) * Math.exp(-hM / H) / H; }
  // Pressure makes lines wider: the lower air takes more than its share.
  const pressed = thin ** 1.5 * 1.5 / scale;
  if (p.gases.co2) k += grown(depthAt(CARBON, um), share(p.gases.co2, 44) / 6) * pressed;
  if (p.gases.ch4) k += grown(depthAt(METHANE, um), share(p.gases.ch4, 16)) * pressed;
  if (p.gases.o2) {
    const much = p.gases.o2 / 0.21 * column / 10300;
    k += grown(depthAt(OXYGEN, um), much) * pressed + depthAt(OZONE, um) * Math.min(much, 1) ** 0.4 * Math.exp(-(((hM - 2.8 * scale) / (0.75 * scale)) ** 2)) / (0.75 * scale * 1.7725);
  }
  return k;
}

/** Absorbing part of water's index by wavelength, um (PRIOR, after the usual tables of liquid water). */
const DROP_K: Table = [[0.2, 1e-7], [0.3, 1e-8], [0.45, 9e-10], [0.55, 2e-9], [0.65, 1.7e-8], [0.75, 1.6e-7], [0.86, 3e-7], [1, 2.9e-6], [1.25, 1.1e-5], [1.45, 3.3e-4], [1.65, 8e-5], [1.94, 1.4e-3], [2.2, 2.9e-4], [2.6, 3e-3], [2.95, 0.29], [3.3, 0.04], [3.75, 0.0034], [4.7, 0.015], [5.3, 0.01], [6.1, 0.13], [7.5, 0.033], [10, 0.051], [12, 0.2], [15, 0.4], [20, 0.39], [30, 0.33], [60, 0.5], [200, 0.5], [500, 0.6], [1000, 0.9], [3000, 1.9], [1e4, 2.8], [3e4, 2.5], [1e5, 1], [1e6, 0.2]];
export const dropK = (um: number) => depthAt(DROP_K, um);
/** Water swallows this share of light a metre. */
export const soaks = (um: number) => 4 * Math.PI * dropK(um) / (um * 1e-6);
/** Drops of 9 um: depth over that at 0.55 um, and the share of light a deep cloud of them sends back over what one without loss does. Anomalous diffraction (van de Hulst 1957). */
export function drops(um: number, radiusUm = 9): { depth: number; keeps: number } {
  const x = 2 * Math.PI * radiusUm / um, k = dropK(um), r = 2 * x * 0.33, u = 4 * x * k;
  const ext = r < 0.05 ? r * r / 2 : 2 - 4 / r * Math.sin(r) + 4 / (r * r) * (1 - Math.cos(r)), abs = u < 0.02 ? 2 * u / 3 : 1 + 2 * Math.exp(-u) / u + 2 * (Math.exp(-u) - 1) / (u * u), sca = Math.max(Math.min(ext, 2.4) - abs, 1e-9), all = sca + abs;
  // Of what a cloud meets, how much it loses at each meeting, with the light thrown on counted as not met.
  const lose = abs / all, g = x > 3 ? 0.85 : 0.85 * Math.min(1, (x / 3) ** 2), s = Math.sqrt(lose / Math.max(1 - (1 - lose) * g, 1e-6));
  return { depth: all / 2, keeps: (1 - s) / (1 + 1.4 * s) };
}
