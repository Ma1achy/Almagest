/**
 * The Sun's neighbourhood: real catalogue stars where the sky is known.
 *
 * Hipparcos is complete to V ~ 7.3 (ESA 1997, ESA SP-1200, vol. 1, sec.
 * 1.2), so a V < 6.5 selection is complete even for stars whose true
 * extinction exceeds the mean by 0.8 mag.
 */
import { HIPPARCOS_COUNT, HIPPARCOS_DATA } from '../../../../generated/hipparcos-data';
import { inReach } from './near-light';
import { SUN_POSITION } from '../../catalogue/milky-way';
import { attenuationKLambda, visualContinuum } from '../../spectrum/stellar-spectra';

/** Faintest catalogue star, V, as seen from the Sun. */
export const CATALOGUE_V = 6.5;
/** Mean V extinction in the solar neighbourhood: A0 mag/kpc in the plane
 * (Whittet 2003, Dust in the Galactic Environment, sec. 3.1: 0.7-1.9) within
 * a dust layer of scale height H kpc (Marshall et al. 2006, A&A 453, 635:
 * 125 pc; Drimmel & Spergel 2001: 134 pc). */
export const EXTINCTION_A0 = 1.0;
export const EXTINCTION_H = 0.1;
/** The Sun's absolute r magnitude (AB), as in default_sed_v2.json. */
const M_R_SUN = 4.65;

/** Mean V extinction (mag) to distance d (kpc) at Galactic latitude sin b. */
export function meanExtinctionV(dKpc: number, sinB: number) {
  const s = Math.max(Math.abs(sinB), 1e-3);
  const x = dKpc * s / EXTINCTION_H;
  return x > 1e-6 ? EXTINCTION_A0 * EXTINCTION_H / s * -Math.expm1(-x) : EXTINCTION_A0 * dKpc;
}

// source: Hipparcos V selection in tools/stars/hipparcos.py and the distance modulus at 1 kpc.
const LIMIT_NMGY = 10 ** (.4 * (22.5 - CATALOGUE_V));
const SUN_POWER_KPC2 = 1e6 * 10 ** (.4 * (CATALOGUE_V - M_R_SUN - 10));

export function measuredPowerKpc2(visualScale: number, age: number, extinctionMag: number, distanceKpc: number) {
  const observedNmgy = visualScale * visualContinuum(age, CATALOGUE_LOG_Z);
  return observedNmgy / LIMIT_NMGY * distanceKpc ** 2 * 10 ** (.4 * extinctionMag);
}

function requiredPowerKpc2(distanceKpc: number, heightKpc: number) {
  const extinctionMag = meanExtinctionV(distanceKpc, heightKpc / distanceKpc);
  return distanceKpc ** 2 * 10 ** (.4 * extinctionMag);
}

export function ownedByCatalogue(x: number, y: number, z: number, lum1e6LsunR: number, kpcPerUnit: number) {
  const dx = x - SUN_POSITION[0], dy = y - SUN_POSITION[1], dz = z - SUN_POSITION[2];
  const distanceKpc = Math.max(Math.hypot(dx, dy, dz) * kpcPerUnit, 1e-6);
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

/** Star-forming population age (log10 yr) whose solar-metallicity SSP has
 * the requested SDSS g - r (default_sed_v2.json at log Z = 0.25, along its
 * monotonic branch). Bluer than -0.49 or redder than 0.87 clamps. */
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

/** Reddest population colour (g - r) the lookup reaches, at log Z = 0.25. */
export const POPULATION_REDDEST = .87;
/** Intrinsic optical depth (V) that reddens the reddest population to g - r:
 * cool giants and supergiants (K-M, g - r to ~1.7) are redder than any
 * population, so the excess is carried with the extinction curve
 * (tile-cull-count.wgsl), pivoted on V. SDSS g and r at 0.4686 and 0.6166 um. */
export function colourDepth(gr: number) {
  const excess = Math.max(gr - POPULATION_REDDEST, 0);
  return excess / (1.0857 * (attenuationKLambda(.4686) - attenuationKLambda(.6166)));
}

export interface CatalogueStar { visualScale: number; av: number; x: number; y: number; z: number; lum1e6LsunR: number; age: number; gr: number; depth: number }

let decoded: Float32Array | undefined;
/** The catalogue stars in scene units, most luminous first. */
export function catalogueStars(kpcPerUnit: number): CatalogueStar[] {
  if (!decoded) {
    const bytes = Uint8Array.from(atob(HIPPARCOS_DATA), c => c.charCodeAt(0));
    decoded = new Float32Array(bytes.buffer, 0, HIPPARCOS_COUNT * 5);
  }
  const unit = 1e-3 / kpcPerUnit;
  return Array.from({length: HIPPARCOS_COUNT}, (_, i) => {
    const o = 5 * i;
    // Invert tools/stars/hipparcos.py before quantising position to scene units.
    const pc = Math.hypot(decoded![o]!, decoded![o + 1]!, decoded![o + 2]!);
    const av = meanExtinctionV(pc / 1000, decoded![o + 2]! / pc);
    const v = decoded![o + 3]! + 5 * Math.log10(pc / 10) + .41 * decoded![o + 4]! - .01 + av;
    const age = ageForColour(decoded![o + 4]!);
    const visualScale = 10 ** (.4 * (22.5 - v)) / visualContinuum(age, CATALOGUE_LOG_Z);
    return {
      visualScale, av,
      x: SUN_POSITION[0] + decoded![o]! * unit,
      y: SUN_POSITION[1] + decoded![o + 1]! * unit,
      z: SUN_POSITION[2] + decoded![o + 2]! * unit,
      lum1e6LsunR: 10 ** (-.4 * (decoded![o + 3]! - M_R_SUN)) * 1e-6,
      age,
      gr: decoded![o + 4]!,
      depth: colourDepth(decoded![o + 4]!),
    };
  });
}
