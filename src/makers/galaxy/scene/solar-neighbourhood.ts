/**
 * The Sun's neighbourhood: real catalogue stars where the sky is known.
 *
 * One rule decides who owns a star. A star belongs to the catalogue when,
 * seen from the Sun, it would be brighter than CATALOGUE_V with the mean
 * extinction below. Every other star stays procedural. The rule is keyed to
 * world position and luminosity only, never to the camera, so the two sets
 * never stack and nothing pops as the camera leaves the Sun:
 *  - the Hipparcos stars with V < CATALOGUE_V are placed at their parallax
 *    distances with luminosities de-reddened by the same mean extinction
 *    (tools/stars/hipparcos.py);
 *  - the explicit procedural stars (camera-starfield.ts) skip every star the
 *    rule assigns to the catalogue;
 *  - the diffuse population removes those candidates from the counts at
 *    each depth and subtracts their expected luminosity. Hipparcos
 *    measurements are independent of this expectation.
 *
 * Hipparcos is complete to V ~ 7.3 (ESA 1997, ESA SP-1200, vol. 1, sec.
 * 1.2), so a V < 6.5 selection is complete even for stars whose true
 * extinction exceeds the mean by 0.8 mag.
 */
import { HIPPARCOS_COUNT, HIPPARCOS_DATA } from '../../../generated/hipparcos-data';
import { SUN_POSITION } from '../milky-way';
import { attenuationKLambda, visualContinuum } from '../spectra';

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

/** Whether a star of r-band luminosity `lum1e6LsunR` at scene position
 * (x, y, z) belongs to the catalogue (see the module comment). */
export function ownedByCatalogue(x: number, y: number, z: number, lum1e6LsunR: number, kpcPerUnit: number) {
  if (!(lum1e6LsunR > 0)) return false;
  const dx = x - SUN_POSITION[0], dy = y - SUN_POSITION[1], dz = z - SUN_POSITION[2];
  const dKpc = Math.max(Math.hypot(dx, dy, dz) * kpcPerUnit, 1e-6);
  const absolute = M_R_SUN - 2.5 * Math.log10(lum1e6LsunR * 1e6);
  const apparent = absolute + 5 * Math.log10(dKpc * 100) + meanExtinctionV(dKpc, dz * kpcPerUnit / dKpc);
  return apparent < CATALOGUE_V;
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
