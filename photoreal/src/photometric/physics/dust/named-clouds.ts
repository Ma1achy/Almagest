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
// Each cloud is a 3D Gaussian ellipsoid. Its dust mass is taken out of the
// clumped map around it (gas-maps.ts), so the clumped mean is unchanged and
// the clouds are structure, not extra dust. dust-density.wgsl reads four
// vec4 rows per cloud:
//   [4 k]     centre xyz (scene units), w dust mass: integral of tau_V per
//             scene unit over the volume (tau_V scene unit^2)
//   [4 k + 1] unit major axis, w its sigma (scene units); largest sigma
//   [4 k + 2] unit second axis, w sigma
//   [4 k + 3] unit third axis, w sigma
import localIsm from '../data/local-ism.json';
import { MILKY_WAY, galacticDirection } from '../../milky-way';
import { cloudCatalogue, random } from '../gas/clouds';
import { radialPair, type AnalyticDiscGas } from '../gas/gas-field';
import { KAPPA_D } from '../gas/metallicity';
import { verticalAt } from '../gas/vertical';
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';

/** GMCs placed per galaxy: the most massive ranks of the catalogue. */
export const GMC_COUNT = 64;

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
}

const FWHM = 1 / (2 * Math.sqrt(2 * Math.log(2)));

/** The nearby complexes, for a scene whose Sun sits in the Local Bubble. */
function localComplexes(gas: AnalyticDiscGas, k: number): NamedCloud[] {
  const sun = [MILKY_WAY.r0Kpc / k, 0, MILKY_WAY.zSunKpc / k];
  return localIsm.clouds.map((c) => {
    const f = galacticDirection(c.l, c.b);
    // Sky basis at (l, b): north toward the Galactic pole, east toward +l.
    const east = [Math.sin(c.l * Math.PI / 180), Math.cos(c.l * Math.PI / 180), 0];
    const north = [east[1]! * f[2] - east[2]! * f[1], east[2]! * f[0] - east[0]! * f[2], east[0]! * f[1] - east[1]! * f[0]];
    const pa = c.paDeg * Math.PI / 180;
    const major = north.map((n, i) => Math.cos(pa) * n + Math.sin(pa) * east[i]!);
    const minor = north.map((n, i) => -Math.sin(pa) * n + Math.cos(pa) * east[i]!);
    const d = c.dPc / 1000 / k;
    const width = (deg: number) => d * Math.tan(deg * Math.PI / 180) * FWHM;
    // Depth along the sight line equals the minor width (local-ism.json).
    const sMaj = width(c.majDeg), sMin = width(c.minDeg);
    // Peak column tau0 = M / (2 pi sigma_major sigma_minor) through the centre.
    const mass = c.av / 1.086 * 2 * Math.PI * sMaj * sMin;
    const centre: [number, number, number] = [sun[0]! + d * f[0], sun[1]! + d * f[1], sun[2]! + d * f[2]];
    const r = Math.hypot(centre[0], centre[1]) * k;
    const dg = radialPair(gas.tables, r).dg;
    return { centre, mass, axes: [major, minor, [...f]], sigma: [sMaj, sMin, sMin],
      gasMsun: dg ? mass * k * k * 1e6 / (KAPPA_D * dg) : 0, rKpc: r, name: c.name };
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
    const x = c.r * Math.cos(c.phi) / k, y = c.r * Math.sin(c.phi) / k;
    out.push({ centre: [x, y, evalYoungMidplaneZ(ctx, c.r / k, c.phi) + dz],
      mass: KAPPA_D * pair.dg * (1 - t.ep) * c.mass / (1e6 * k * k),
      axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], sigma: [s, s, sz], gasMsun: c.mass, rKpc: c.r, name: `GMC ${i}` });
  }
  if ((ctx.params.localBubble ?? 0) > 0) out.push(...localComplexes(gas, k));
  return out;
}
