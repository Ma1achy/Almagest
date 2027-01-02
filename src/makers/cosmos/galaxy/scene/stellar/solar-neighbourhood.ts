/**
 * The Sun's neighbourhood: real catalogue stars where the sky is known.
 *
 * Hipparcos is complete to V ~ 7.3 (ESA 1997, ESA SP-1200, vol. 1, sec.
 * 1.2), so a V < 6.5 selection is complete even for stars whose true
 * extinction exceeds the mean by 0.8 mag.
 */
import * as det from '../../../../../core/math/det';
import { HIPPARCOS_COUNT, HIPPARCOS_DATA } from '../../../../../generated/hipparcos-data.gen';
import { inReach } from './near-light';
import { SUN_POSITION, fromTable } from '../../catalogue/milky-way';
import { attenuationKLambda, visualContinuum } from '../../spectrum/emission/stellar-spectra';

export const CATALOGUE_V = 6.5;
/** Mean V extinction in the solar neighbourhood: A0 mag/kpc in the plane
 * (Whittet 2003, Dust in the Galactic Environment, sec. 3.1: 0.7-1.9) within
 * a dust layer of scale height H kpc (Marshall et al. 2006, A&A 453, 635:
 * 125 pc; Drimmel & Spergel 2001: 134 pc). */
export const EXTINCTION_A0 = 1.0;
export const EXTINCTION_H = 0.1;
// source: default_sed_v2.json (AB)
const M_R_SUN = 4.65;

export function meanExtinctionV(dKpc: number, sinB: number) {
  const s = Math.max(Math.abs(sinB), 1e-3);
  const x = dKpc * s / EXTINCTION_H;
  return x > 1e-6 ? EXTINCTION_A0 * EXTINCTION_H / s * -det.expm1(-x) : EXTINCTION_A0 * dKpc;
}

// source: Hipparcos V selection in tools/build/tables/hipparcos.py and the distance modulus at 1 kpc.
const LIMIT_NMGY = det.pow10((.4 * (22.5 - CATALOGUE_V)));
const SUN_POWER_KPC2 = 1e6 * det.pow10((.4 * (CATALOGUE_V - M_R_SUN - 10)));

export function measuredPowerKpc2(visualScale: number, age: number, extinctionMag: number, distanceKpc: number) {
  const observedNmgy = visualScale * visualContinuum(age, CATALOGUE_LOG_Z);
  return observedNmgy / LIMIT_NMGY * (distanceKpc * distanceKpc) * det.pow10((.4 * extinctionMag));
}

function requiredPowerKpc2(distanceKpc: number, heightKpc: number) {
  const extinctionMag = meanExtinctionV(distanceKpc, heightKpc / distanceKpc);
  return (distanceKpc * distanceKpc) * det.pow10((.4 * extinctionMag));
}

export function ownedByCatalogue(x: number, y: number, z: number, lum1e6LsunR: number, kpcPerUnit: number) {
  const dx = x - SUN_POSITION[0], dy = y - SUN_POSITION[1], dz = z - SUN_POSITION[2];
  const distanceKpc = Math.max(det.hypot(dx, dy, dz) * kpcPerUnit, 1e-6);
  return lum1e6LsunR * SUN_POWER_KPC2 > requiredPowerKpc2(distanceKpc, dz * kpcPerUnit);
}

// source: full down to the survey limit, the same factor of two in flux as the near stars' handover.
export function catalogueShare(distanceKpc: number, heightKpc: number, powerKpc2: number) {
  const reach = inReach(distanceKpc);
  if (!reach || !(powerKpc2 > 0)) return 0;
  if (!distanceKpc) return 1;
  const required = requiredPowerKpc2(distanceKpc, heightKpc);
  // source: Perlin (2002) quintic interpolation, zero slope and curvature at both ends.
  const t = Math.min(1, Math.max(0, required / (powerKpc2 * reach) - 1));
  return reach * (1 - t * t * t * (10 + t * (6 * t - 15)));
}

export function proceduralShare(distanceKpc: number, heightKpc: number, lum1e6LsunR: number) {
  return 1 - catalogueShare(distanceKpc, heightKpc, lum1e6LsunR * SUN_POWER_KPC2);
}

// source: default_sed_v2.json at log Z = 0.25 (log10 yr)
const AGE_BY_COLOUR: readonly (readonly [number, number])[] = [
  [-0.49, 6.4], [-0.34, 7.0], [-0.22, 7.2], [-0.10, 7.4], [-0.06, 7.6], [-0.03, 8.1], [0.09, 8.6],
  [0.29, 8.85], [0.51, 9.1], [0.60, 9.3], [0.67, 9.5], [0.73, 9.7], [0.77, 9.85], [0.82, 10.0], [0.87, 10.15],
];
export const CATALOGUE_LOG_Z = 0.25;
export function ageForColour(gr: number) {
  const t = AGE_BY_COLOUR;
  if (gr <= t[0]![0]) return t[0]![1];
  for (let i = 1; i < t.length; i++) {
    const [c1, a1] = t[i]!, [c0, a0] = t[i - 1]!;
    if (gr <= c1) return a0 + (a1 - a0) * (gr - c0) / (c1 - c0);
  }
  return t[t.length - 1]![1];
}

export const POPULATION_REDDEST = .87;
export function colourDepth(gr: number) {
  const excess = Math.max(gr - POPULATION_REDDEST, 0);
  return excess / (1.0857 * (attenuationKLambda(.4686) - attenuationKLambda(.6166)));
}

export interface CatalogueStar { visualScale: number; av: number; x: number; y: number; z: number; lum1e6LsunR: number; age: number; gr: number; depth: number }

let decoded: Float32Array | undefined;
export function catalogueStars(kpcPerUnit: number): CatalogueStar[] {
  if (!decoded) {
    const bytes = Uint8Array.from(atob(HIPPARCOS_DATA), c => c.charCodeAt(0));
    decoded = new Float32Array(bytes.buffer, 0, HIPPARCOS_COUNT * 5);
  }
  const unit = 1e-3 / kpcPerUnit;
  return Array.from({length: HIPPARCOS_COUNT}, (_, i) => {
    const o = 5 * i;
    // source: tools/build/tables/hipparcos.py
    const [x, y, z] = fromTable(decoded![o]!, decoded![o + 1]!, decoded![o + 2]!), pc = det.hypot(x, y, z);
    return { x: SUN_POSITION[0] + x * unit, y: SUN_POSITION[1] + y * unit, z: SUN_POSITION[2] + z * unit, ...seenFrom(pc, decoded![o + 3]!, decoded![o + 4]!, meanExtinctionV(pc / 1000, z / pc)) };
  });
}

function seenFrom(pc: number, absoluteR: number, gr: number, av: number): Omit<CatalogueStar, 'x' | 'y' | 'z'> {
  const v = absoluteR + 5 * det.log10(pc / 10) + .41 * gr - .01 + av, age = ageForColour(gr);
  return { visualScale: det.pow10((.4 * (22.5 - v))) / visualContinuum(age, CATALOGUE_LOG_Z), av, lum1e6LsunR: det.pow10((-.4 * (absoluteR - M_R_SUN))) * 1e-6, age, gr, depth: colourDepth(gr) };
}

// source: Willmer 2018, arXiv:1804.07788, table 3, absolute AB magnitudes of the Sun, 5.11 in g and 4.65 in r
const SUN_GR = .46;
// source: OURS, a measured star is given by its light at a place, for the Sun ten parsecs above it, where that is its absolute magnitude
export function sunAmongStars(kpcPerUnit: number): CatalogueStar & { readonly seenAt: readonly [number, number, number] } {
  const [x, y, z] = SUN_POSITION;
  return { x, y, z, ...seenFrom(10, M_R_SUN, SUN_GR, 0), seenAt: [x, y, z + .01 / kpcPerUnit] };
}
