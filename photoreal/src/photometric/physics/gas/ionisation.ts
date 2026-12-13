import { molecularSite, random } from './clouds';
import type { AnalyticDiscGas } from './gas-field';
import { oh12 } from './metallicity';
import { evalDiscWarpZ } from '../../subsystems/galaxy-field';

// Case B, low-density hydrogen, Te ~ 10^4 K. Q in photons/s, ne in cm^-3.
export function stromgrenPc(q: number, ne: number) {
  return Math.cbrt(3 * q / (4 * Math.PI * 2.59e-13 * ne * ne)) / 3.085677581e18;
}

export interface YoungSite {
  x: number; y: number; z: number; tangent: number;
  ageMyr: number; q: number; density: number; logZ: number;
}

// Temporary structure adapter. Each parent is the same mass rank as a
// resolved molecular cloud. Replace this function with the young-star
// catalogue when the structure half exposes physical ages and Q(H).
export function youngSite(field: AnalyticDiscGas, id: number): YoungSite {
  const ctx = field.frame, seed = ctx.params.seed;
  const { r, phi } = molecularSite(field, id, seed);
  const radius = r / field.kpcPerUnit;
  const column = field.sigma('H2', r, phi);
  const ageMyr = 1 + 5 * random(seed, id, 10);
  const logZ = oh12(field.tables.profiles, r) - 8.69;
  // Truncated cluster mass function dN/dM ~ M^-2. The molecular
  // reservoir limits conversion and O-star deaths reduce Q after 3 Myr.
  const cluster = 900 / (.004 + random(seed, id, 11));
  const fuel = column / (column + 5);
  const q = 5e46 * cluster * fuel * Math.exp(-Math.max(0, ageMyr - 3) / 1.25);
  // Effective rms density in the cleared volume, not the much
  // higher density inside unresolved neutral cores.
  const density = (1.4 + .9 * Math.sqrt(column)) / (1 + .15 * ageMyr);
  return { x: radius * Math.cos(phi), y: radius * Math.sin(phi),
    z: evalDiscWarpZ(ctx, radius, phi), ageMyr, q, density, logZ,
    tangent: phi + Math.PI / 2 - ctx.winding * Math.atan(ctx.tanPitch) };
}
