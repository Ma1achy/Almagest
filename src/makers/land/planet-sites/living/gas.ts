import type { AirLevel } from '../../../../core/physics/matter/weather/air-column';
import { asin, cos, exp, positivePower, sin } from '../../../../core/math/det';
import { CARBON, depthAt, grown, METHANE, OXYGEN, OZONE, VAPOUR, type DepthTable } from '../../../../core/physics/light/gas/depths';
import type { Planet } from './record';
import { wet } from './record';

export const airWarmth = (p: Planet, lapse: number, hM: number) => Math.max(p.warmth - lapse * Math.max(hM, 0), 0.74 * p.warmth);
// source: takenAt, vapour column in kg/m² and scale height relative to well mixed dry air
export const vapourKgM2 = (p: Planet) => wet(p) ? 20 * exp(.062 * (Math.min(p.warmth, 330) - 288)) : 0;
export const vapourScaleM = (dryScaleM: number) => .27 * dryScaleM;
// source: Kasting et al. 1985, the ozone of an air falls far more slowly than its oxygen; here as a share of the Earth's
export const ozoneOf = (p: Planet) => positivePower(Math.min((p.gases.o2 ?? 0) / 0.21 * p.pressure / p.gravity / 10300, 1), 0.4);
// source: Van Heuklon 1979, Solar Energy 22, 63: 235 + (150 + 40 season) sin^2(1.28 latitude) Dobson units in the north and 235 + (100 + 30 season) sin^2(1.5 latitude) in the south, most of it 41 degrees of the star's way after the spring of either half. Here the mean of both halves, over the mean of the whole ball, for the winds of the heights carry it from the warm belt to the poles on any world; without seasons its winter heaps none up
const DOBSON = { least: 235, more: 125, season: 35, widens: 1.39, mean: 294.35 }, AFTER_SPRING_RAD = 41 * Math.PI / 180, EARTH_LEANS = sin(23.44 * Math.PI / 180);
export function ozoneShareAt(sinLatitude: number, season?: { readonly longitudeRad: number; readonly tiltRad: number }): number {
  const { least, more, season: swing, widens, mean } = DOBSON, high = sin(widens * asin(Math.max(-1, Math.min(1, sinLatitude))));
  const spring = season ? cos(season.longitudeRad - AFTER_SPRING_RAD) * Math.sign(sinLatitude) * Math.min(1, sin(season.tiltRad) / EARTH_LEANS) : 0;
  return (least + (more + swing * spring) * high * high) / mean;
}
// source: a gas whose lines are widened by the air over it takes light as its density times the root of the pressure; in any air that bears itself that comes to two thirds of a scale height in all
export function takenAt(p: Planet, scaleM: number, hM: number, { pressure, density }: Pick<AirLevel, 'pressure' | 'density'>, um: number, ozoneShare = 1): number {
  const column = p.pressure / p.gravity, share = (g: number, molar: number) => column * g * molar / 28.97;
  let k = 0;
  if (wet(p)) { const v = vapourKgM2(p) / 20, H = vapourScaleM(scaleM); k += grown(depthAt(VAPOUR, um), v) * exp(-hM / H) / H; }
  const pressed = density * Math.sqrt(pressure) * 1.5 / scaleM;
  if (p.gases.co2) k += grown(depthAt(CARBON, um), share(p.gases.co2, 44) / 6) * pressed;
  if (p.gases.ch4) k += grown(depthAt(METHANE, um), share(p.gases.ch4, 16)) * pressed;
  if (p.gases.o2) {
    const much = p.gases.o2 / 0.21 * column / 10300, ozoneZ = (hM - 2.8 * scaleM) / (0.75 * scaleM);
    k += grown(depthAt(OXYGEN, um), much) * pressed + depthAt(OZONE, um) * ozoneOf(p) * ozoneShare * exp(-(ozoneZ * ozoneZ)) / (0.75 * scaleM * 1.7725);
  }
  return k;
}

// source: ESTIMATE, liquid water imaginary index tables; um
const DROP_K: DepthTable = [[0.2, 1e-7], [0.3, 1e-8], [0.45, 9e-10], [0.55, 2e-9], [0.65, 1.7e-8], [0.75, 1.6e-7], [0.86, 3e-7], [1, 2.9e-6], [1.25, 1.1e-5], [1.45, 3.3e-4], [1.65, 8e-5], [1.94, 1.4e-3], [2.2, 2.9e-4], [2.6, 3e-3], [2.95, 0.29], [3.3, 0.04], [3.75, 0.0034], [4.7, 0.015], [5.3, 0.01], [6.1, 0.13], [7.5, 0.033], [10, 0.051], [12, 0.2], [15, 0.4], [20, 0.39], [30, 0.33], [60, 0.5], [200, 0.5], [500, 0.6], [1000, 0.9], [3000, 1.9], [1e4, 2.8], [3e4, 2.5], [1e5, 1], [1e6, 0.2]];
export const dropK = (um: number) => depthAt(DROP_K, um);
export const soaks = (um: number) => 4 * Math.PI * dropK(um) / (um * 1e-6);
// source: van de Hulst 1957 (anomalous diffraction)
export function drops(um: number, radiusUm = 9): { depth: number; keeps: number } {
  const x = 2 * Math.PI * radiusUm / um, k = dropK(um), r = 2 * x * 0.33, u = 4 * x * k;
  const emu = u < 0.02 ? 0 : exp(-u);
  const ext = r < 0.05 ? r * r / 2 : 2 - 4 / r * sin(r) + 4 / (r * r) * (1 - cos(r)), abs = u < 0.02 ? 2 * u / 3 : 1 + 2 * emu / u + 2 * (emu - 1) / (u * u), sca = Math.max(Math.min(ext, 2.4) - abs, 1e-9), all = sca + abs;
  const x3 = x / 3, lose = abs / all, g = x > 3 ? 0.85 : 0.85 * Math.min(1, x3 * x3), s = Math.sqrt(lose / Math.max(1 - (1 - lose) * g, 1e-6));
  return { depth: all / 2, keeps: (1 - s) / (1 + 1.4 * s) };
}
