import { gasConstantJMolK } from '../../../../../../core/physics/constants';
import type { Ice } from './glacier';

// source: glacier.ts shallow-ice solver year in s, ice density in kg/m³ and Glen rate factor in Pa^-3 s^-1.
export const flowYearS = 3.156e7;
export const iceDensityKgM3 = 917;
export const temperateRatePerPa3S = 2.4e-24;

// source: Cuffey & Paterson, Physics of Glaciers, 4th ed., ch. 3, Arrhenius activation energies J/mol either side of -10 C.
function ratePerPa3S(temperatureK: number) {
  const warmK = Math.max(263.15, Math.min(temperatureK, 273.15));
  const warm = 115000 * (1 / warmK - 1 / 273.15);
  const cold = 60000 * Math.max(0, 1 / temperatureK - 1 / 263.15);
  return temperateRatePerPa3S * Math.exp(-(warm + cold) / gasConstantJMolK);
}

// source: Nye (1955), Comments on Dr Loewe's letter and notes on crevasses, dry closely spaced cracks, Glen n=3.
export function opening(ice: Ice, i: number, n: number, dxM: number, gravityMps2: number, temperatureK: number) {
  const gradient = (axis: Float32Array, stride: number) =>
    (ice.u[i + stride]! * axis[i + stride]! - ice.u[i - stride]! * axis[i - stride]!) / (2 * dxM);
  const xx = gradient(ice.sx, 1), yy = gradient(ice.sy, n);
  const xy = (gradient(ice.sx, n) + gradient(ice.sy, 1)) / 2;
  const normalRad = Math.atan2(2 * xy, xx - yy) / 2;
  const extensionPerYear = Math.max(0, (xx + yy + Math.hypot(xx - yy, 2 * xy)) / 2);
  const stressPa = Math.cbrt(extensionPerYear / (flowYearS * ratePerPa3S(temperatureK)));
  const depthM = Math.min(ice.H[i]!, 2 * stressPa / (iceDensityKgM3 * gravityMps2));
  // source: ESTIMATE, interpolate the water/view.ts temperate spacing/depth pair 58/24 within its 30–90 m spacing range.
  const spacingM = Math.min(90, Math.max(30, depthM * 58 / 24));
  return { normalRad, extensionPerYear, depthM, spacingM };
}
