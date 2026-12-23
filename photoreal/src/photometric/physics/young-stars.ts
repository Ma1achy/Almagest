/**
 * Stars of the last 100 Myr as groups, each born from the molecular gas and
 * carried to where it is now: the source of a disc's blue arms. Under 10 Myr
 * they are knots beside the gas; older ones make a smooth skirt, turned past
 * the arm by the rotation and spread by their own motions. One law for all ages.
 *
 *  * Births: molecular mass over its depletion time, at the sites of the same
 *    law as the clouds and the associations (gas/clouds.ts molecularSite).
 *  * The sites know the gas in 64 steps round a ring; the finer patches and
 *    cloud complexes of the gas maps (gas/disc-structure.ts) weight each group,
 *    so knots gather where the dust does.
 *  * Groups are born in complexes, 27 to one place of the law, scattered on three
 *    scales and close in age: 20 Myr over a complex, 7 over a trio (Efremov & Elmegreen
 *    1998 find age spread growing with size to the power .3; the sizes and 27 are assumed).
 *  * Group masses: dN/dM ~ M^-2 up to 1e5 Msun [assumed; R136 in the LMC has at least
 *    2.2e4 inside 4.7 pc, Andersen+2009]. Below 1e3 Msun groups are not told apart.
 *  * Motion since birth, in the frame of the arm pattern: rotation, and an epicycle from
 *    the clouds' own random speed, 7.8 km/s (Stark & Brand 1989).
 *  * A group's stars leave it at 3 km/s [assumed; measured associations 2-5].
 *    Epicycles hold them within about 3 km/s / kappa across the disc; along it
 *    they shear into a stream, followed as STREAMS parts once past 10 Myr.
 */
import { gathered, molecularSite, random } from './gas/clouds';
import { KNOT_LIFE, lightPerFormed, youngPlace, YOUNG_LIFE } from './galaxy-model';
import { MYR_PER_KPC_PER_KMS } from './units';
import { evalSpiralKinematics, evalYoungMidplaneZ, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import { birthFactor } from '../subsystems/star-clusters';
import { SECH2_RMS, youngHeight } from './stellar-layers';
import { erf } from '../observe/psf';

export const GROUP_MIN = 1e3, GROUP_MAX = 1e5;
const CLOUD_SPEED = 7.8, LEAVE_SPEED = 3, BIRTH_SIZE = .02;
/** Most groups followed. A galaxy that forms more has each stand for several. */
const MOST = 40000, STREAMS = 4;
/** Groups to a complex, and the scatter (kpc) of the complex's thirds, their thirds, and the groups. */
const COMPLEX = 27, SCATTER = [.2, .1, .05];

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
  const mean = GROUP_MIN * Math.log(GROUP_MAX / GROUP_MIN) / (1 - GROUP_MIN / GROUP_MAX);
  const n = Math.min(MOST, Math.ceil(formed / mean)), rows: number[] = [], stars: number[] = [], stand: number[] = [], total = [0, 0];
  const normal = (id: number, j: number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, id, j)))) * Math.cos(2 * Math.PI * random(seed, id, j + 1));
  const height = youngHeight(ctx);
  let site = { r: 0, phi: 0 };
  // The kinematics' clock runs in steps of 20 Myr; without a rotation table its rates are per step already.
  const rate = ctx.potential?.table ? 20 / MYR_PER_KPC_PER_KMS : 1, speed = 20 / MYR_PER_KPC_PER_KMS / k;
  for (let i = 0; i < n; i++) {
    // Ids past the clouds' and the associations' own, so no draw is shared.
    const id = 200000 + i;
    if (i % COMPLEX === 0) {
      const s = molecularSite(gas, 200000 + i / COMPLEX, seed);
      site = { r: s.r, phi: s.phi };
    }
    let dx = 0, dy = 0;
    [COMPLEX / 3, COMPLEX / 9, 1].forEach((n, l) => {
      const own = 300000 + 1e6 * (l + 1) + Math.floor(i / n);
      dx += SCATTER[l]! * normal(own, 20); dy += SCATTER[l]! * normal(own, 22);
    });
    const bornR = Math.hypot(site.r + dx, dy), bornPhi = site.phi + Math.atan2(dy, site.r + dx), r0 = bornR / k, kin = evalSpiralKinematics(ctx, r0);
    const age = (YOUNG_LIFE * random(seed, 200000 + Math.floor(i / COMPLEX), 10) + 20 * random(seed, 200000 + Math.floor(i / 9), 16) + 7 * random(seed, id, 10)) % YOUNG_LIFE, t = age / 20;
    const mass = 1 / (1 - (1 - GROUP_MIN / GROUP_MAX) * random(seed, id, 11));
    const fast = CLOUD_SPEED * speed * Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, id, 12)))), way = 2 * Math.PI * random(seed, id, 13);
    const om = kin.omega * rate, ka = kin.kappa * rate, old = age >= KNOT_LIFE, parts = old ? STREAMS : 1;
    const phase = bornPhi + kin.driftPerUnitTime * t, size = BIRTH_SIZE / k + LEAVE_SPEED * speed * Math.min(t, 1 / ka);
    const rich = gathered(gas, bornR, bornPhi);
    const light = mass * rich * (1 - youngPlace(age).region) * lightPerFormed(age) / parts;
    for (let part = 0; part < parts; part++) {
      const own = old ? LEAVE_SPEED * speed * Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, id, 14 + 2 * part)))) : 0;
      const a = 2 * Math.PI * random(seed, id, 15 + 2 * part);
      const [dr, ahead] = epicycle(om, ka, fast * Math.cos(way) + own * Math.cos(a), fast * Math.sin(way) + own * Math.sin(a), t);
      const r = Math.abs(r0 + dr), phi = phase - ctx.winding * ahead / Math.max(r0, .02);
      const x = r * Math.cos(phi), y = r * Math.sin(phi), l = light * birthFactor(ctx, r0, x, y);
      rows.push(x, y, size, old ? 0 : l, old ? l : 0);
      // The young layer's own height and mid-plane, as in the field (stellar-field.wgsl disc_density).
      // A complex stands together: its parts lie as far apart in height as across the disc, as far as the layer allows.
      const layer = height(r)[0], deep = (layer * k * SECH2_RMS) ** 2, share = [0, 0, 0, 0];
      let left = 1;
      for (let l = 2; l >= 0; l--) left -= share[l + 1] = Math.min(left, SCATTER[l]! ** 2 / deep);
      share[0] = left;
      const g = Math.sqrt(share[0]!) * normal(300000 + Math.floor(i / COMPLEX), 24) + [COMPLEX / 3, COMPLEX / 9, 1].reduce((s, n, l) =>
        s + Math.sqrt(share[l + 1]!) * normal(300000 + 1e6 * (l + 1) + (l < 2 ? Math.floor(i / n) : i * STREAMS + part), 24), 0);
      const z = Math.atanh(Math.max(-.999, Math.min(.999, erf(g * Math.SQRT1_2))));
      stars.push(6 + Math.log10(Math.max(1, age)), evalYoungMidplaneZ(ctx, r, phi, x, y) + layer * z);
      stand.push(z, z * z + Math.min(size / layer, SECH2_RMS) ** 2);
      total[old ? 1 : 0]! += l;
    }
  }
  for (let i = 0; i < rows.length; i += 5) { rows[i + 3]! /= total[0]! || 1; rows[i + 4]! /= total[1]! || 1; }
  return { rows: Float32Array.from(rows), stars: Float32Array.from(stars), stand: Float32Array.from(stand) };
}
