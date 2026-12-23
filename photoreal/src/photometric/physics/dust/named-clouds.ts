// Named clouds: the molecular clouds the clumped channel carries as real,
// individually placed structures instead of statistics.
//
//   * The galaxy's largest GMCs: the top of the cloud catalogue
//     (physics/gas/clouds.ts). Arm mass function dN/dM ~ M^-1.7 (Colombo+2014,
//     -2.4 between arms), sizes from the pressure-set surface density (Larson's
//     constant column, R = sqrt(M / pi Sigma)), sites on the arm and bar
//     shocks of the H2 field (molecularSite).
//   * In a scene with the Sun (`localBubble` > 0), the nearby complexes at
//     their measured distance, sky size and Planck A_V (physics/data/
//     local-ism.json): the march's analytic screens, now part of the density.
//
// Each cloud is a 3D Gaussian ellipsoid or an Edenhofer mixture. Its dust mass is taken out of the
// clumped map around it (gas-maps.ts), so the clumped mean is unchanged and
// the clouds are structure, not extra dust. dust-density.wgsl reads four
// vec4 rows per cloud:
//   [4 k]     centre xyz (scene units), w dust mass: integral of tau_V per
//             scene unit over the volume (tau_V scene unit^2)
//   [4 k + 1] unit major axis, w its sigma (scene units); largest sigma
//   [4 k + 2] unit second axis, w sigma
//   [4 k + 3] unit third axis, w sigma
import { complexShapes, localParents } from '../../subsystems/local-ism';
import { cloudCatalogue, random } from '../gas/clouds';
import { radialPair, type AnalyticDiscGas } from '../gas/gas-field';
import { KAPPA_D } from '../gas/metallicity';
import { verticalAt } from '../gas/vertical';
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';

/** GMCs placed per galaxy: the most massive ranks of the catalogue. */
export const GMC_COUNT = 64;
/** Of those, the ranks drawn in four parts, the rest in two: a march cost. */
const GMC_FINE = 16;
/** Median angle of a cloud's long side to its orbit, trailing, and the half range about it (radians) [assumed]. */
const GMC_TILT = .45, GMC_TILT_RANGE = .8;

export interface NamedCloud {
  centre: [number, number, number];
  /** Dust mass, tau_V scene unit^2. */
  mass: number;
  /** Unit axes, major first, and their sigmas (scene units). */
  axes: [number[], number[], number[]];
  sigma: [number, number, number];
  /** Gas mass (Msun) and galactocentric radius (kpc), for the books. */
  gasMsun: number;
  rKpc: number;
  name: string;
  /** The nearby complex whose measured shape it takes. */
  shape?: string;
}

function localComplexes(gas: AnalyticDiscGas, k: number): NamedCloud[] {
  return localParents(k).map(c => {
    const r = Math.hypot(c.centre[0], c.centre[1]) * k;
    const dg = radialPair(gas.tables, r).dg;
    return { ...c, gasMsun: dg ? c.mass * k * k * 1e6 / (KAPPA_D * dg) : 0, rKpc: r };
  });
}

/** The galaxy's named clouds (scene units). */
export function namedClouds(gas: AnalyticDiscGas, ctx: GalaxyStructureContext = gas.frame, count = GMC_COUNT): NamedCloud[] {
  const t = gas.tables, k = t.kpcPerUnit, seed = ctx.params.seed >>> 0;
  const out: NamedCloud[] = [];
  for (const [i, c] of cloudCatalogue(gas, count, seed).entries()) {
    const pair = radialPair(t, c.r);
    if (!pair.dg) continue;
    // Gaussian of the same mean column as the cloud's disc: 2 pi s^2 = pi R^2.
    const s = c.radius / Math.SQRT2 / 1000 / k;
    // The molecular layer flattens the largest clouds: at most 0.9 of its rms
    // thick (gas-dust.ts H2 sheets), the rest of the layer's variance as
    // centroid scatter about the corrugated mid-plane.
    const rms = verticalAt(t.vertical, c.r).H2.rms / 1000 / k;
    const sz = Math.min(s, .9 * rms), spread = Math.sqrt(Math.max(0, rms * rms - sz * sz));
    const u = Math.max(1e-9, random(seed, i, 11));
    const dz = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random(seed, i, 12)) * spread;
    // A cloud known only by its mass takes the outline of a measured complex
    // near the Sun, at the same area, so none is a round spot seen from above.
    const shapes = complexShapes(i < GMC_FINE ? 4 : 2), shape = shapes[Math.floor(random(seed, i, 13) * shapes.length) % shapes.length]!;
    const long = Math.sqrt(shape.aspect);
    const angle = c.phi + Math.PI / 2 - ctx.winding * (GMC_TILT + GMC_TILT_RANGE * (2 * random(seed, i, 14) - 1));
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const x = c.r * Math.cos(c.phi) / k, y = c.r * Math.sin(c.phi) / k;
    out.push({ centre: [x, y, evalYoungMidplaneZ(ctx, c.r / k, c.phi) + dz],
      mass: KAPPA_D * pair.dg * (1 - t.ep) * c.mass / (1e6 * k * k),
      axes: [[ca, sa, 0], [-sa, ca, 0], [0, 0, 1]], sigma: [s * long, s / long, Math.min(sz, s / long)], shape: shape.name, gasMsun: c.mass, rKpc: c.r, name: `GMC ${i}` });
  }
  if ((ctx.params.localBubble ?? 0) > 0) out.push(...localComplexes(gas, k));
  return out;
}
