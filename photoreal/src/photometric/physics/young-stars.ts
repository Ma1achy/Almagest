/**
 * Stars of the last 126 Myr as groups, each born from the molecular gas and
 * carried to where it is now: the source of a disc's blue arms. Under 20 Myr
 * they are knots beside the gas; older ones make a smooth skirt, turned past
 * the arm by the rotation and spread by their own motions. One law for all ages.
 *
 *  * Births: molecular mass over its depletion time, at the sites of the same
 *    law as the clouds and the associations (gas/clouds.ts molecularSite).
 *  * The sites know the gas in 64 steps round a ring; the finer patches and
 *    cloud complexes of the gas maps (gas/disc-structure.ts) weight each group,
 *    so knots gather where the dust does.
 *  * Group masses: dN/dM ~ M^-2 up to 2e5 Msun, the cut-off of young clusters
 *    in spirals (Larsen 2009). Below 1e3 Msun groups are not told apart.
 *  * Motion since birth, in the frame of the arm pattern: rotation, and an epicycle from
 *    the clouds' own random speed, 7.8 km/s (Stark & Brand 1989).
 *  * A group's stars leave it at 3 km/s [assumed; measured associations 2-5].
 *    Epicycles hold them within about 3 km/s / kappa across the disc; along it
 *    they shear into a stream, followed as STREAMS parts once past 20 Myr.
 */
import { random, molecularSite } from './gas/clouds';
import { complexesAt, discStructure, LOG_SIGMA, patchGain, structureAt } from './gas/disc-structure';
import { bins } from './gas/gas-field';
import { lightPerFormed, youngPlace, YOUNG_LIFE } from './galaxy-model';
import { MYR_PER_KPC_PER_KMS } from './units';
import { evalSpiralKinematics, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import { birthFactor } from '../subsystems/star-clusters';

export const GROUP_MIN = 1e3, GROUP_MAX = 2e5;
/** Age that parts knots from skirt, Myr: the two spectra of the young stars (stellar-spectra.wgsl). */
export const KNOT_LIFE = 20;
const CLOUD_SPEED = 7.8, LEAVE_SPEED = 3, BIRTH_SIZE = .02;
/** Most groups followed. A galaxy that forms more has each stand for several. */
const MOST = 40000, STREAMS = 4;

/** Epicyclic shift (radial, forward) after `t` for random speed (u, v), all in one unit of time. */
export function epicycle(omega: number, kappa: number, u: number, v: number, t: number): [number, number] {
  const s = Math.sin(kappa * t), c = 1 - Math.cos(kappa * t), g = 2 * omega / kappa;
  return [(u * s + g * v * c) / kappa, v * t - g * u * c / kappa - g * g * v * (t - s / kappa)];
}

/** Rows of x, y, sigma (scene units) and the shares of the knots' and of the skirt's light (each adds to 1). */
export function youngGroups(ctx: GalaxyStructureContext): Float32Array | undefined {
  const gas = ctx.gas;
  if (!gas?.tables) return undefined;
  const seed = ctx.params.seed >>> 0, k = gas.kpcPerUnit;
  const formed = gas.tables.mH2 / gas.tables.depletion * YOUNG_LIFE * 1e6;
  const mean = GROUP_MIN * Math.log(GROUP_MAX / GROUP_MIN) / (1 - GROUP_MIN / GROUP_MAX);
  const n = Math.min(MOST, Math.ceil(formed / mean)), rows: number[] = [], total = [0, 0];
  // The kinematics' clock runs in steps of 20 Myr; without a rotation table its rates are per step already.
  const rate = ctx.potential?.table ? 20 / MYR_PER_KPC_PER_KMS : 1, speed = 20 / MYR_PER_KPC_PER_KMS / k;
  const structure = discStructure(ctx);
  const gathered = (r: number, phi: number, cell: number) => {
    const { log, gate } = structureAt(structure, r, phi, cell);
    return patchGain(LOG_SIGMA.H2, log, gate) * complexesAt(structure, r, phi, cell, gate);
  };
  for (let i = 0; i < n; i++) {
    // Ids past the clouds' and the associations' own, so no draw is shared.
    const id = 200000 + i, site = molecularSite(gas, id, seed), r0 = site.r / k, kin = evalSpiralKinematics(ctx, r0);
    const age = YOUNG_LIFE * random(seed, id, 10), t = age / 20;
    const mass = 1 / (1 - (1 - GROUP_MIN / GROUP_MAX) * random(seed, id, 11));
    const fast = CLOUD_SPEED * speed * Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, id, 12)))), way = 2 * Math.PI * random(seed, id, 13);
    const om = kin.omega * rate, ka = kin.kappa * rate, old = age >= KNOT_LIFE, parts = old ? STREAMS : 1;
    const phase = site.phi + kin.driftPerUnitTime * t, size = BIRTH_SIZE / k + LEAVE_SPEED * speed * Math.min(t, 1 / ka);
    const rich = gathered(site.r, site.phi, .05) / gathered(site.r, site.phi, 2 * Math.PI * site.r / bins);
    const light = mass * rich * (1 - youngPlace(age).region) * lightPerFormed(age) / parts;
    for (let part = 0; part < parts; part++) {
      const own = old ? LEAVE_SPEED * speed * Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, id, 14 + 2 * part)))) : 0;
      const a = 2 * Math.PI * random(seed, id, 15 + 2 * part);
      const [dr, ahead] = epicycle(om, ka, fast * Math.cos(way) + own * Math.cos(a), fast * Math.sin(way) + own * Math.sin(a), t);
      const r = Math.abs(r0 + dr), phi = phase - ctx.winding * ahead / Math.max(r0, .02);
      const x = r * Math.cos(phi), y = r * Math.sin(phi), l = light * birthFactor(ctx, r0, x, y);
      rows.push(x, y, size, old ? 0 : l, old ? l : 0);
      total[old ? 1 : 0]! += l;
    }
  }
  for (let i = 0; i < rows.length; i += 5) { rows[i + 3]! /= total[0]! || 1; rows[i + 4]! /= total[1]! || 1; }
  return Float32Array.from(rows);
}
