/**
 * Stars of the last 100 Myr as groups, each born from the molecular gas and
 * carried to where it is now: the source of a disc's blue arms. Under 10 Myr
 * they are knots beside the gas; older ones make a smooth skirt, turned past
 * the arm by the rotation and spread by their own motions. One law for all ages.
 *
 *  * Births: molecular mass over its depletion time, at the sites of the same
 *    law as the clouds and the associations (gas/clouds.ts molecularSite).
 *  * The sites know the gas in 64 steps round a ring; the finer patches and
 *    cloud complexes of the gas maps (gas/disc-structure.ts) choose among a few of them,
 *    so knots gather where the dust does. Stars form as gas to the power 1.4 (Kennicutt 1998 [PRIOR]).
 *  * Groups are born in nests within nests: 81 to one place of the law, three to a nest on each of
 *    four scales that fall by 2.08, which gives the dimension ln 3 / ln 2.08 = 1.5 measured for young
 *    stars and clusters in galaxies (1.5 +- .15). Nests also stand alone at each size, about as many stars at each (assumed): a few great complexes, many small ones. The great ones are near .6 kpc across, as M31's. A nest is drawn out
 *    along the arm. Ages are close within one: 20 Myr over a complex, 7 over nine groups (Efremov & Elmegreen
 *    1998 find age spread growing with size to the power .3; the number 81 is assumed).
 *  * Group masses: dN/dM ~ M^-2 up to 1e5 Msun [assumed; R136 in the LMC has at least
 *    2.2e4 inside 4.7 pc, Andersen+2009]. Below 1e3 Msun groups are not told apart.
 *  * Motion since birth, in the frame of the arm pattern: rotation, and an epicycle from
 *    the clouds' own random speed, 7.8 km/s (Stark & Brand 1989).
 *  * A group's stars leave it at 3 km/s [assumed; measured associations 2-5].
 *    Epicycles hold them within about 3 km/s / kappa across the disc; along it
 *    they shear into a stream, followed as STREAMS parts once past 10 Myr.
 */
import { gathered, molecularSite, random } from './gas/clouds';
import { layerRipple } from './gas/ripple';
import { modulation, radialPair } from './gas/gas-field';
import { KNOT_LIFE, lightPerFormed, youngPlace, YOUNG_LIFE } from './galaxy-model';
import { MYR_PER_KPC_PER_KMS } from './units';
import { randF32 } from '../../core/rng';
import { STREAM_PHOTO_KNOTS } from '../../core/streams';
import { evalSpiralKinematics, evalYoungMidplaneZ, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import { birthFactor } from '../subsystems/star-clusters';
import { SECH2_RMS, youngHeight } from './stellar-layers';
import { memberPlace } from './member-place';

export const GROUP_MIN = 1e3, GROUP_MAX = 1e5;
const CLOUD_SPEED = 7.8, LEAVE_SPEED = 3, BIRTH_SIZE = .011;
/** Most groups followed. A galaxy that forms more has each stand for several. */
const MOST = 40000, STREAMS = 4;
/** Groups to a complex, and the scatter (kpc) of its thirds, their thirds, and so on down to the groups. */
const COMPLEX = 81, SCATTER = [.27, .13, .0625, .03];
/** Molecular column (Msun/pc^2) at which clusters reach GROUP_MAX. */
const FULL_COLUMN = 25;
/** Below this column (Msun/pc^2) gas forms stars ever less well: the outer disc has few complexes. Near the turn to mostly atomic gas; the form is assumed. */
const POOR_COLUMN = 5;
/** Spread (kpc, 1 sigma) of the stars that have left their group for good: a blue haze along the arms under the clumps. Assumed. */
const HAZE = .22;
/** Places weighed for one complex. */
const PLACES = 4;
/** The brightest groups are drawn as this many uneven parts, nested like the stars of one (subsystems/near-groups.ts memberPlace): a round spot has no such group. */
const SPLIT = 1500, PARTS = 12;
/** Length over breadth of a nest along the arm, on the largest scale. Assumed. */
const DRAWN = 1.9;
/** Size of a group at birth, kpc (1 sigma): grows with mass to the power .3 about BIRTH_SIZE at 1e4 Msun, with a spread of .45 in ln. Assumed. */
const birthSize = (mass: number, z: number) => BIRTH_SIZE * (mass / 1e4) ** .3 * Math.exp(.45 * z);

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

/** First id of the groups' members (subsystems/near-groups.ts). */
export const GROUP_ID = 60000;

/** A group young enough to light its gas: place (scene units), age (Myr), its size among all as drawn (nothing of the galaxy's settings is in it, so an edit does not change their order), and its own number. */
export interface Birth { x: number; y: number; z: number; ageMyr: number; draw: number; id: number }
/** Oldest group listed in `births`, Myr. */
export const BIRTH_LIFE = 8;

/** `parts`: the rows for a light map, the brightest groups in pieces; `rows`: whole groups, x, y, sigma (scene units) and the shares of the knots' and of the skirt's light (each adds to 1); `stars`: log10 yr and height (scene units) of each part, the first of them the rows'; `stand`: that height over the
 * mid-plane, and the mean square of it for the group's stars, in units of the layer's sech^2 height (volume/young-map.ts). */
export function youngGroups(ctx: GalaxyStructureContext): { rows: Float32Array; parts: Float32Array; stars: Float32Array; stand: Float32Array; births: Birth[] } | undefined {
  const gas = ctx.gas;
  if (!gas?.tables) return undefined;
  const seed = ctx.params.seed >>> 0, k = gas.kpcPerUnit;
  const formed = gas.tables.mH2 / gas.tables.depletion * YOUNG_LIFE * 1e6;
  const mean = GROUP_MIN * Math.log(GROUP_MAX / GROUP_MIN) / (1 - GROUP_MIN / GROUP_MAX);
  const n = Math.min(MOST, Math.ceil(formed / mean)), rows: number[] = [], stars: number[] = [], stand: number[] = [], births: Birth[] = [], total = [0, 0];
  const normal = (id: number, j: number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, id, j)))) * Math.cos(2 * Math.PI * random(seed, id, j + 1));
  const home = (ctx.params.localBubble ?? 0) > 0, height = youngHeight(ctx), sinPitch = ctx.tanPitch / Math.hypot(1, ctx.tanPitch), cosPitch = 1 / Math.hypot(1, ctx.tanPitch);
  let site = { r: 0, phi: 0 }, wealth = 1, luck = 1, nest = COMPLEX;
  // The kinematics' clock runs in steps of 20 Myr; without a rotation table its rates are per step already.
  const rate = ctx.potential?.table ? 20 / MYR_PER_KPC_PER_KMS : 1, speed = 20 / MYR_PER_KPC_PER_KMS / k;
  for (let i = 0; i < n; i++) {
    // Ids past the clouds' and the associations' own, so no draw is shared.
    const id = 200000 + i;
    if (i % COMPLEX === 0) { const q = random(seed, 200000 + i, 61); nest = q < .08 ? COMPLEX : q < .3 ? COMPLEX / 3 : q < .65 ? COMPLEX / 9 : COMPLEX / 27; }
    if (i % nest === 0) {
      // The law knows the gas in 64 steps round a ring: among a few of its places, the finer map's gas decides.
      let sum = 0;
      for (let p = 0; p < PLACES; p++) {
        const s = molecularSite(gas, 200000 + PLACES * i / 3 + p, seed), here = Math.max(.02, modulation(radialPair(gas.tables, s.r), 'H2', s.phi)), w = (gathered(gas, s.r, s.phi) * here) ** 1.4 / here;
        sum += w;
        if (random(seed, id, 50 + p) * sum <= w) site = { r: s.r, phi: s.phi };
      }
      // Thin gas has no great complexes: the largest cloud goes with the column (assumed linear).
      const column = gas.sigma('H2', site.r, site.phi) / FULL_COLUMN;
      while (nest > 3 && nest / COMPLEX > 2 * column) nest /= 3;
      // Few rich complexes, many poor ones.
      luck = Math.exp(.5 * normal(id, 60)); wealth = luck * Math.min(1, gas.sigma('H2', site.r, site.phi) / POOR_COLUMN);
    }
    // Radial and forward steps down the nests; the larger ones are drawn out along the arm.
    let dx = 0, dy = 0;
    SCATTER.forEach((scatter, l) => {
      if (3 ** (SCATTER.length - l) > nest) return;
      const own = 300000 + 1e6 * (l + 1) + Math.floor(i / 3 ** (SCATTER.length - 1 - l)), stretch = Math.sqrt(DRAWN) ** (1 / (l + 1));
      const a = scatter * stretch * normal(own, 20), b = scatter / stretch * normal(own, 22);
      dx += a * sinPitch + b * cosPitch; dy += ctx.winding * (a * cosPitch - b * sinPitch);
    });
    const bornR = Math.hypot(site.r + dx, dy), bornPhi = site.phi + Math.atan2(dy, site.r + dx), r0 = bornR / k, kin = evalSpiralKinematics(ctx, r0);
    const age = (YOUNG_LIFE * random(seed, 200000 + Math.floor(i / nest), 10 + nest) + 20 * random(seed, 200000 + Math.floor(i / 9), 16) + 7 * random(seed, id, 10)) % YOUNG_LIFE, t = age / 20;
    // The largest cluster falls with the gas's column: no giants in the thin outer disc. The column of full size is assumed.
    // The Milky Way's near stars are tabled for full clusters everywhere (subsystems/near-groups.ts SHARE).
    const most = home ? GROUP_MAX : Math.max(10 * GROUP_MIN, GROUP_MAX * Math.min(1, gas.sigma('H2', bornR, bornPhi) / FULL_COLUMN));
    const mass = 1 / (1 - (1 - GROUP_MIN / most) * random(seed, id, 11));
    const fast = CLOUD_SPEED * speed * Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, id, 12)))), way = 2 * Math.PI * random(seed, id, 13);
    const om = kin.omega * rate, ka = kin.kappa * rate, old = age >= KNOT_LIFE, parts = old ? STREAMS : 1;
    const phase = bornPhi + kin.driftPerUnitTime * t, size = birthSize(GROUP_MIN * mass, normal(id, 40)) / k + LEAVE_SPEED * speed * Math.min(t, 1 / ka);
    const rich = wealth * Math.sqrt(gathered(gas, bornR, bornPhi));
    const light = mass * rich * (1 - youngPlace(age).region) * lightPerFormed(age) / parts;
    for (let part = 0; part < parts; part++) {
      const own = old ? LEAVE_SPEED * speed * Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, id, 14 + 2 * part)))) : 0;
      const a = 2 * Math.PI * random(seed, id, 15 + 2 * part);
      const [dr, ahead] = epicycle(om, ka, fast * Math.cos(way) + own * Math.cos(a), fast * Math.sin(way) + own * Math.sin(a), t);
      const r = Math.abs(r0 + dr), phi = phase - ctx.winding * ahead / Math.max(r0, .02);
      const x = r * Math.cos(phi), y = r * Math.sin(phi), l = light * birthFactor(ctx, r0, x, y);
      rows.push(x, y, old && part >= STREAMS / 2 ? Math.max(size, HAZE / k) : size, old ? 0 : l, old ? l : 0);
      // The young layer's own height and mid-plane, as in the field (stellar-field.wgsl disc_density).
      const u = 2 * randF32(seed, STREAM_PHOTO_KNOTS, stars.length / 2, 90) - 1;
      const layer = height(r)[0], up = Math.atanh(Math.max(-.999, Math.min(.999, u)));
      stars.push(6 + Math.log10(Math.max(1, age)), evalYoungMidplaneZ(ctx, r, phi, x, y) + layerRipple(ctx, r * k, phi) + layer * up);
      stand.push(up, up * up + Math.min(rows.at(-3)! / layer, SECH2_RMS) ** 2);
      total[old ? 1 : 0]! += l;
      if (age < BIRTH_LIFE && l > 0) births.push({ x, y, z: stars.at(-1)!, ageMyr: age, draw: luck / (1 - (1 - GROUP_MIN / GROUP_MAX) * random(seed, id, 11)), id: i });
    }
  }
  for (let i = 0; i < rows.length; i += 5) { rows[i + 3]! /= total[0]! || 1; rows[i + 4]! /= total[1]! || 1; }
  const whole = Float32Array.from(rows);
  split(rows, stars, stand, seed, k);
  return { rows: whole, parts: Float32Array.from(rows), stars: Float32Array.from(stars), stand: Float32Array.from(stand), births };
}

/** Replace the brightest rows by parts that add up to them, at the places of their brightest members (subsystems/near-groups.ts), so a knot has the same clumps from near and far. */
function split(rows: number[], stars: number[], stand: number[], seed: number, kpc: number) {
  const n = rows.length / 5, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => rows[5 * b + 3]! + rows[5 * b + 4]! - rows[5 * a + 3]! - rows[5 * a + 4]!);
  const at: [number, number, number] = [0, 0, 0];
  for (const i of order.slice(0, SPLIT)) {
    const [x, y, sigma, knot, skirt] = rows.slice(5 * i, 5 * i + 5) as [number, number, number, number, number], [age, z] = [stars[2 * i]!, stars[2 * i + 1]!];
    const w = Array.from({ length: PARTS }, (_, j) => 10 ** (1.3 * random(seed, 9e6 + i, 70 + j))), sum = w.reduce((a, b) => a + b, 0);
    for (let j = 0; j < PARTS; j++) {
      // Shares of the scatter fall by .379 a level, so .42 of sigma is what one part keeps.
      memberPlace(seed, GROUP_ID + i, j, sigma * 1000 * kpc, 10 ** (age - 6), at);
      const o = j ? rows.length : 5 * i, q = j ? stars.length : 2 * i;
      [x + sigma * at[0], y + sigma * at[1], sigma * (.16 + .4 * random(seed, 9e6 + i, 90 + j)), knot * w[j]! / sum, skirt * w[j]! / sum].forEach((v, c) => { rows[o + c] = v; });
      stars[q] = age; stars[q + 1] = z; stand[q] = stand[2 * i]!; stand[q + 1] = stand[2 * i + 1]!;
    }
  }
}
