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
import { complexShapes, localParents, measuredShare, type Complex } from '../../subsystems/local-ism';
import { cloudCatalogue, random } from '../gas/clouds';
import { eddyStrain, radialPair, type AnalyticDiscGas } from '../gas/gas-field';
import { KAPPA_D } from '../gas/metallicity';
import { verticalAt } from '../gas/vertical';
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';

/** GMCs placed per galaxy: the most massive ranks of the catalogue. */
export const GMC_COUNT = 64;
/** Of those, the ranks drawn in four parts, the rest in two: a march cost. */
const GMC_FINE = 16;
/** Spread of the parts' masses (ln), places and widths (ln) about the complex they are taken from [assumed]. */
const PART_SPREAD = { mass: .4, place: .4, width: .3 } as const;

/**
 * Outline of a cloud known only by its mass: a complex measured near the Sun,
 * its parts moved and resized at random, turned to any angle, mirrored or
 * not, then sheared by one turnover of the gas layer in the local rotation
 * (eddyStrain). No two clouds share an outline. `s` is the round cloud's
 * sigma, `sz` its height.
 */
function gmcShape(gas: AnalyticDiscGas, winding: number, seed: number, i: number, c: { r: number; phi: number }, s: number, sz: number) {
  const shapes = complexShapes(i < GMC_FINE ? 4 : 2), u = (lane: number) => random(seed, i, 13 + lane);
  const { rows, aspect } = shapes[Math.min(shapes.length - 1, Math.floor(u(0) * shapes.length))]!;
  const normal = (k: number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, u(2 * k + 3)))) * Math.cos(2 * Math.PI * u(2 * k + 4));
  const wide = [s * Math.sqrt(aspect), s / Math.sqrt(aspect), Math.min(sz, s / Math.sqrt(aspect))] as const;
  // Columns: where the complex's long and short axis go in (radial, tangential), sheared so that the outside trails.
  const turn = 2 * Math.PI * u(1), mirror = u(2) < .5 ? -1 : 1, trail = winding * Math.abs(eddyStrain(gas.model, c.r));
  const shear = (x: number, y: number) => [x, y + trail * x] as const;
  const [ax, ay] = shear(Math.cos(turn), Math.sin(turn)), [bx, by] = shear(-mirror * Math.sin(turn), mirror * Math.cos(turn));
  const er = [Math.cos(c.phi), Math.sin(c.phi)] as const;
  const plane = (x: number, y: number) => [x * er[0] - y * er[1], x * er[1] + y * er[0]] as const;
  const drawn = rows.map((row, k) => ({ share: row[0]! * Math.exp(PART_SPREAD.mass * normal(6 * k)),
    at: [0, 1, 2].map(a => (row[1 + a]! + (a < 2 ? PART_SPREAD.place * normal(6 * k + 1 + a) : 0)) * wide[a]!),
    size: [0, 1, 2].map(a => row[4 + a]! * wide[a]! * (a < 2 ? Math.exp(PART_SPREAD.width * normal(6 * k + 3 + a)) : 1)) }));
  const total = drawn.reduce((t, d) => t + d.share, 0);
  const mean = [0, 1, 2].map(a => drawn.reduce((t, d) => t + d.share / total * d.at[a]!, 0));
  const parts = drawn.map(({ share, at, size }) => {
    const x = at[0]! - mean[0]!, y = at[1]! - mean[1]!, p = size[0]! ** 2, q = size[1]! ** 2;
    // Covariance in (radial, tangential), then its axes.
    const xx = p * ax * ax + q * bx * bx, yy = p * ay * ay + q * by * by, xy = p * ax * ay + q * bx * by;
    const half = Math.hypot((xx - yy) / 2, xy), angle = .5 * Math.atan2(2 * xy, xx - yy), major = plane(Math.cos(angle), Math.sin(angle));
    const offset = plane(x * ax + y * bx, x * ay + y * by);
    return { share: share / total, offset: [offset[0], offset[1], at[2]! - mean[2]!] as [number, number, number],
      axes: [[...major, 0], [-major[1], major[0], 0], [0, 0, 1]] as [number[], number[], number[]],
      sigma: [Math.sqrt((xx + yy) / 2 + half), Math.sqrt(Math.max(1e-30, (xx + yy) / 2 - half)), Math.min(size[2]!, sz)] as [number, number, number] };
  });
  return { sigma: [...wide] as [number, number, number], parts };
}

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
  parts?: Complex['parts'];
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
  const out: NamedCloud[] = [], solar = (ctx.params.localBubble ?? 0) > 0;
  for (const [i, c] of cloudCatalogue(gas, count, seed).entries()) {
    const pair = radialPair(t, c.r);
    // Where measured clouds hold the dust, the generated ones give theirs up.
    const own = solar ? 1 - measuredShare(c.r * Math.cos(c.phi), c.r * Math.sin(c.phi)) : 1;
    if (!pair.dg || own < 1e-3) continue;
    // Gaussian of the same mean column as the cloud's disc: 2 pi s^2 = pi R^2.
    const s = c.radius / Math.SQRT2 / 1000 / k;
    // The molecular layer flattens the largest clouds: at most 0.9 of its rms
    // thick (gas-dust.ts H2 sheets), the rest of the layer's variance as
    // centroid scatter about the corrugated mid-plane.
    const rms = verticalAt(t.vertical, c.r).H2.rms / 1000 / k;
    const sz = Math.min(s, .9 * rms), spread = Math.sqrt(Math.max(0, rms * rms - sz * sz));
    const u = Math.max(1e-9, random(seed, i, 11));
    const dz = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random(seed, i, 12)) * spread;
    const { sigma, parts } = gmcShape(gas, ctx.winding, seed, i, c, s, sz);
    const x = c.r * Math.cos(c.phi) / k, y = c.r * Math.sin(c.phi) / k;
    out.push({ centre: [x, y, evalYoungMidplaneZ(ctx, c.r / k, c.phi) + dz],
      mass: own * KAPPA_D * pair.dg * (1 - t.ep) * c.mass / (1e6 * k * k),
      axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], sigma, parts, gasMsun: own * c.mass, rKpc: c.r, name: `GMC ${i}` });
  }
  if (solar) out.push(...localComplexes(gas, k));
  return out;
}
