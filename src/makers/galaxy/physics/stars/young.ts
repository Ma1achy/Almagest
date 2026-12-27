/**
 * Stars of the last 100 Myr as groups, each born from the molecular gas and
 * carried to where it is now: the source of a disc's blue arms. Under 10 Myr
 * they are knots beside the gas; older ones make a smooth skirt, turned past
 * the arm by the rotation and spread by their own motions. One law for all ages.
 *
 *  * Births: molecular mass over its depletion time, at the sites of the same
 *    law as the clouds and the associations (makers/galaxy/physics/gas/clouds.ts molecularSite).
 *  * The sites know the gas in 64 steps round a ring; the finer patches and
 *    cloud complexes of the gas maps (makers/galaxy/physics/gas/flow/disc-structure.ts) weight each group,
 *    so knots gather where the dust does.
 *  * Young stars have no size of their own: they gather on every scale from some
 *    10 pc to .7 kpc, irregular and nested, with mass going as size to the power 1.5
 *    (LMC, Miller+2022 2202.09267; M33 1.6-2.0, Bastian+2007 0706.0495). So births come in complexes of
 *    dN/dM ~ M^-2 (no scale preferred), each split in four again and again
 *    down to groups of PIECE. The surface density, about 1 Msun/pc^2, is assumed.
 *  * Parts born close are close in age: 20 Myr over .2 kpc, going as size to
 *    the power .33 (Efremov & Elmegreen 1998, LMC).
 *  * A tenth of the stars are born in bound clusters (M31 4-8 %, Johnson+2016 1606.05349), dN/dM ~ M^-2 from 1e3 to
 *    1e5 Msun [assumed; R136 in the LMC has at least 2.2e4 inside 4.7 pc, Andersen+2009], which stay together.
 *  * Motion since birth, in the frame of the arm pattern: rotation, and an epicycle from
 *    the clouds' own random speed, 7.8 km/s (Stark & Brand 1989). Parts of a complex differ in speed as
 *    clouds do over their size: 1.1 km/s (size / pc)^.38 in three axes (Larson 1981), with size four
 *    times the scatter.
 *  * A group's stars leave it at 3 km/s [assumed; measured associations 2-5].
 *    Epicycles hold them within about 3 km/s / kappa across the disc; along it
 *    they shear into a stream.
 */
import { gathered, molecularSite, random } from '../gas/clouds';
import { KNOT_LIFE, lightPerFormed, youngPlace, YOUNG_LIFE } from '../galaxy-model';
import { MYR_PER_KPC_PER_KMS } from '../../../../core/math/dynamics-units';
import { evalSpiralKinematics, evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { birthFactor } from '../../subsystems/stars/star-clusters';
import { SECH2_RMS, youngHeight } from '../stellar/layers';
import { erf } from '../../../../core/math/erf';

export const GROUP_MIN = 1e3, GROUP_MAX = 1e5;
const CLOUD_SPEED = 7.8, LEAVE_SPEED = 3;
/** Share of the clouds' random energy that parts `s` kpc apart do not share. */
const apart = (s: number) => Math.min(1, (1.1 / Math.sqrt(3) * (4000 * s) ** .38 / CLOUD_SPEED) ** 2);
/** Mass of a group (Msun), and the most groups followed: a galaxy that forms more has heavier ones. */
export const PIECE = 1500;
const MOST = 140000;
/** Share of the stars born in bound clusters. */
export const BOUND = .1;
/** Scatter (kpc, each axis) of the parts of a complex of `mass` Msun, and the largest and least massive complex. */
const scatter = (mass: number) => .2 * (mass / 1.25e5) ** (1 / 1.5);
const COMPLEX_MAX = 8e5;

/** Epicyclic shift (radial, forward) after `t` for random speed (u, v), all in one unit of time. */
export function epicycle(omega: number, kappa: number, u: number, v: number, t: number): [number, number] {
  const s = Math.sin(kappa * t), c = 1 - Math.cos(kappa * t), g = 2 * omega / kappa;
  return [(u * s + g * v * c) / kappa, v * t - g * u * c / kappa - g * g * v * (t - s / kappa)];
}

/** r light of the groups' stars under and over KNOT_LIFE, per Msun/yr of births: all but what stays in H II regions. */
export const GROUP_LIGHT = (() => {
  const out: [number, number] = [0, 0];
  for (let t = .05; t < YOUNG_LIFE; t += .1) out[t < KNOT_LIFE ? 0 : 1] += 1e5 * (1 - youngPlace(t).region) * lightPerFormed(t);
  return out;
})();

/** `rows`: x, y, sigma (scene units) and the shares of the knots' and of the skirt's light (each adds to 1); `stars`: log10 yr and height (scene units) of each row; `stand`: the same height over the
 * mid-plane, and the mean square of it for the group's stars, in units of the layer's sech^2 height. */
export function youngGroups(ctx: GalaxyStructureContext): { rows: Float32Array; stars: Float32Array; stand: Float32Array } | undefined {
  const gas = ctx.gas;
  if (!gas?.tables) return undefined;
  const seed = ctx.params.seed >>> 0, k = gas.kpcPerUnit;
  const formed = gas.tables.mH2 / gas.tables.depletion * YOUNG_LIFE * 1e6;
  const piece = Math.max(PIECE, formed / MOST), n = Math.ceil(formed / piece), rows: number[] = [], stars: number[] = [], stand: number[] = [], total = [0, 0];
  // Clusters by number, for BOUND of the mass.
  const mean = GROUP_MIN * Math.log(GROUP_MAX / GROUP_MIN) / (1 - GROUP_MIN / GROUP_MAX), bound = BOUND * piece / (BOUND * piece + (1 - BOUND) * mean);
  const normal = (id: number, j: number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, id, j)))) * Math.cos(2 * Math.PI * random(seed, id, j + 1));
  const height = youngHeight(ctx);
  let site = { r: 0, phi: 0 };
  // The kinematics' clock runs in steps of 20 Myr; without a rotation table its rates are per step already.
  const rate = ctx.potential?.table ? 20 / MYR_PER_KPC_PER_KMS : 1, speed = 20 / MYR_PER_KPC_PER_KMS / k;
  // Ids past the clouds' and the associations' own, so no draw is shared: a complex by its count, a part by its level and first group.
  // Neighbours share all but their lowest parts, so each level keeps its last draw.
  const levels: { own: number; s: number; x: number; y: number; z: number; t: number; u: number; v: number }[] = [];
  let depth = 0, rich = 1;
  for (let i = 0, first = 0, size = 0, complex = -1, born = 0; i < n; i++) {
    if (i === first + size) {
      complex++; first = i;
      size = Math.max(1, Math.round(1 / (piece / COMPLEX_MAX + (1 - piece / COMPLEX_MAX) * random(seed, 200000 + complex, 11))));
      const s = molecularSite(gas, 200000 + complex, seed);
      site = { r: s.r, phi: s.phi };
      born = YOUNG_LIFE * random(seed, 200000 + complex, 10);
    }
    let dx = 0, dy = 0, age = born, du = 0, dv = 0;
    depth = 0;
    for (let m = 1; m < size; depth++, m *= 4) {
      const own = 1e6 * (depth + 1) + first + m * Math.floor((i - first) / m);
      if (levels[depth]?.own !== own) {
        const s = scatter(Math.min(4 * m, size) * piece);
        const move = Math.sqrt(Math.max(0, apart(s) - (m > 1 ? apart(scatter(m * piece)) : 0)));
        levels[depth] = { own, s, u: move * normal(own, 26), v: move * normal(own, 28), x: s * normal(own, 20), y: s * normal(own, 22), z: normal(own, 24), t: 20 * (s / .2) ** .33 * (random(seed, own, 16) - .5) };
      }
      const part = levels[depth]!;
      dx += part.x; dy += part.y; age += part.t; du += part.u; dv += part.v;
    }
    age = Math.abs(age);
    if (age > YOUNG_LIFE) age = 2 * YOUNG_LIFE - age;
    const id = 1e7 + i, cluster = random(seed, id, 10) < bound, t = age / 20;
    const bornR = Math.hypot(site.r + dx, dy), bornPhi = site.phi + Math.atan2(dy, site.r + dx), r0 = bornR / k, kin = evalSpiralKinematics(ctx, r0);
    const mass = cluster ? GROUP_MIN / (1 - (1 - GROUP_MIN / GROUP_MAX) * random(seed, id, 11)) : piece;
    // What the parts leave of the clouds' speed is the whole complex's; the stars leave with their own.
    const fast = CLOUD_SPEED * speed, whole = Math.sqrt(1 - (size > 1 ? apart(scatter(size * piece)) : 0));
    du = fast * (du + whole * normal(200000 + complex, 26)); dv = fast * (dv + whole * normal(200000 + complex, 28));
    const own = LEAVE_SPEED * speed * Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, id, 14)))), a = 2 * Math.PI * random(seed, id, 15);
    const om = kin.omega * rate, ka = kin.kappa * rate, old = age >= KNOT_LIFE;
    const phase = bornPhi + kin.driftPerUnitTime * t, wide = scatter(piece) / k + (cluster ? 0 : LEAVE_SPEED * speed * Math.min(t, 1 / ka));
    // The gas patches are wide against four groups.
    if ((i - first) % 4 === 0) rich = gathered(gas, bornR, bornPhi);
    const [dr, ahead] = epicycle(om, ka, du + own * Math.cos(a), dv + own * Math.sin(a), t);
    const r = Math.abs(r0 + dr), phi = phase - ctx.winding * ahead / Math.max(r0, .02), x = r * Math.cos(phi), y = r * Math.sin(phi);
    const l = mass * rich * (1 - youngPlace(age).region) * lightPerFormed(age) * birthFactor(ctx, r0, x, y);
    rows.push(x, y, wide, old ? 0 : l, old ? l : 0);
    // The young layer's own height and mid-plane, as in the field (stellar-field.wgsl disc_density).
    // A complex stands together: its parts lie as far apart in height as across the disc, as far as the layer allows.
    const layer = height(r)[0], deep = (layer * k * SECH2_RMS) ** 2;
    let left = 1, g = 0;
    for (let l = 0; l < depth; l++) {
      const part = levels[l]!, share = Math.min(left, part.s * part.s / deep);
      left -= share; g += Math.sqrt(share) * part.z;
    }
    g += Math.sqrt(left) * normal(200000 + complex, 24);
    const z = Math.atanh(Math.max(-.999, Math.min(.999, erf(g * Math.SQRT1_2))));
    stars.push(6 + Math.log10(Math.max(1, age)), evalYoungMidplaneZ(ctx, r, phi, x, y) + layer * z);
    stand.push(z, z * z + Math.min(wide / layer, SECH2_RMS) ** 2);
    total[old ? 1 : 0]! += l;
  }
  for (let i = 0; i < rows.length; i += 5) { rows[i + 3]! /= total[0]! || 1; rows[i + 4]! /= total[1]! || 1; }
  return { rows: Float32Array.from(rows), stars: Float32Array.from(stars), stand: Float32Array.from(stand) };
}
