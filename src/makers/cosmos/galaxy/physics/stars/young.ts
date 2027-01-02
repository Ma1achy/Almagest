/**
 * source: cloud/galaxy-real physics/young-stars.ts, the groups of the last 100 Myr.
 * Kennicutt (1998), stars form as gas to the power 1.4. Nests of three with sizes falling by 2.08: dimension 1.5 +- .15 of young stars and clusters.
 * Efremov and Elmegreen (1998), ages are close within a nest. Stark and Brand (1989), clouds move at 7.8 km/s.
 * Andersen et al. (2009), R136 holds 2.2e4 suns inside 4.7 pc. ESTIMATE: the sizes of nests, columns of full and of poor gas, the haze, the parts.
 */
import * as det from '../../../../../core/math/det';
import { gathered, molecularSite, random } from '../gas/clouds';
import { KNOT_LIFE, lightPerFormed, youngPlace, YOUNG_LIFE } from '../galaxy-model';
import { MYR_PER_KPC_PER_KMS } from '../../../../../core/physics/dynamics/units';
import { evalSpiralKinematics, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { evalYoungMidplaneZ } from '../../subsystems/disc/warp';
import { birthFactor } from '../../subsystems/stars/associations';
import { SECH2_RMS, youngHeight } from '../stellar/layers';
import { modulation, radialPair } from '../gas/structure/columns';
import { erf } from '../../../../../core/math/integration/erf.twin';
import { atOnce } from '../../slices';
import { memberPlace } from './member-place';

export const GROUP_MIN = 1e3, GROUP_MAX = 1e5;
const CLOUD_SPEED = 7.8, LEAVE_SPEED = 3, BIRTH_SIZE = .011;
const MOST = 40000, STREAMS = 4;
const COMPLEX = 81, SCATTER = [.27, .13, .0625, .03] as const, DRAWN = 1.9;
const FULL_COLUMN = 25, POOR_COLUMN = 5, HAZE = .22, PLACES = 4;
const SPLIT = 1500, PARTS = 12, PARTS_ID = 60000;
const birthSize = (mass: number, z: number) => BIRTH_SIZE * det.pow(mass / 1e4, .3) * det.exp(.45 * z);

export function epicycle(omega: number, kappa: number, u: number, v: number, t: number): [number, number] {
  const s = det.sin(kappa * t), c = 1 - det.cos(kappa * t), g = 2 * omega / kappa;
  return [(u * s + g * v * c) / kappa, v * t - g * u * c / kappa - g * g * v * (t - s / kappa)];
}

// source: OURS, a nest narrower than the layer lies at one height in it: each size of nest takes the share of the layer's spread that it covers, the smallest first, and the site the rest
function standing(nests: readonly { readonly scatter: number; readonly drawn: number }[], site: number, layerKpc: number): number {
  const deep = layerKpc * SECH2_RMS;
  let left = 1, sum = 0;
  for (let l = nests.length - 1; l >= 0; l--) {
    const { scatter, drawn } = nests[l]!, part = Math.min(left, scatter / deep * scatter / deep);
    left -= part;
    sum += Math.sqrt(part) * drawn;
  }
  return det.atanh(Math.max(-.999, Math.min(.999, erf((sum + Math.sqrt(left) * site) * Math.SQRT1_2))));
}

export const GROUP_LIGHT = (() => {
  const out: [number, number] = [0, 0];
  for (let t = .05; t < YOUNG_LIFE; t += .1) out[t < KNOT_LIFE ? 0 : 1] += 1e5 * (1 - youngPlace(t).region) * lightPerFormed(t);
  return out;
})();

export interface YoungGroups { rows: Float32Array; parts: Float32Array; stars: Float32Array; stand: Float32Array }
export const youngGroups = (ctx: GalaxyStructureContext): YoungGroups | undefined => atOnce(youngGroupsSteps(ctx));
export function* youngGroupsSteps(ctx: GalaxyStructureContext): Generator<void, YoungGroups | undefined> {
  const gas = ctx.gas;
  if (!gas?.tables) return undefined;
  const seed = ctx.params.seed >>> 0, k = gas.kpcPerUnit;
  const formed = gas.tables.mH2 / gas.tables.depletion * YOUNG_LIFE * 1e6, mean = GROUP_MIN * det.log(GROUP_MAX / GROUP_MIN) / (1 - GROUP_MIN / GROUP_MAX);
  const n = Math.min(MOST, Math.ceil(formed / mean)), rows: number[] = [], stars: number[] = [], stand: number[] = [], total = [0, 0];
  const normal = (id: number, j: number) => Math.sqrt(-2 * det.log(Math.max(1e-9, random(seed, id, j)))) * det.cos(2 * Math.PI * random(seed, id, j + 1));
  const home = (ctx.params.localBubble ?? 0) > 0, height = youngHeight(ctx), sinPitch = ctx.tanPitch / det.hypot(1, ctx.tanPitch), cosPitch = 1 / det.hypot(1, ctx.tanPitch);
  let site = { r: 0, phi: 0 }, wealth = 1, nest = COMPLEX;
  const rate = ctx.potential?.table ? 20 / MYR_PER_KPC_PER_KMS : 1, speed = 20 / MYR_PER_KPC_PER_KMS / k;
  for (let i = 0; i < n; i++) {
    const id = 200000 + i;
    if (i % COMPLEX === 0) { yield; const q = random(seed, id, 61); nest = q < .08 ? COMPLEX : q < .3 ? COMPLEX / 3 : q < .65 ? COMPLEX / 9 : COMPLEX / 27; }
    if (i % nest === 0) {
      let sum = 0;
      for (let place = 0; place < PLACES; place++) {
        const at = molecularSite(gas, 200000 + PLACES * i / 3 + place, seed),
          here = Math.max(.02, modulation(radialPair(gas.tables, at.r), 'H2', at.phi)), weight = det.pow(gathered(gas, at.r, at.phi) * here, 1.4) / here;
        sum += weight;
        if (random(seed, id, 50 + place) * sum <= weight) site = { r: at.r, phi: at.phi };
      }
      const column = gas.sigma('H2', site.r, site.phi);
      while (nest > 3 && nest / COMPLEX > 2 * column / FULL_COLUMN) nest /= 3;
      wealth = det.exp(.5 * normal(id, 60)) * Math.min(1, column / POOR_COLUMN);
    }
    let dx = 0, dy = 0;
    const heights: { readonly scatter: number; readonly drawn: number }[] = [];
    SCATTER.forEach((scatter, l) => {
      if (det.whole(3, SCATTER.length - l) > nest) return;
      const own = 300000 + 1e6 * (l + 1) + Math.floor(i / det.whole(3, SCATTER.length - 1 - l)), stretch = det.pow(Math.sqrt(DRAWN), 1 / (l + 1));
      const a = scatter * stretch * normal(own, 20), b = scatter / stretch * normal(own, 22);
      dx += a * sinPitch + b * cosPitch; dy += ctx.winding * (a * cosPitch - b * sinPitch);
      heights.push({ scatter, drawn: normal(own, 24) });
    });
    const bornR = det.hypot(site.r + dx, dy), bornPhi = site.phi + det.atan2(dy, site.r + dx), r0 = bornR / k, kin = evalSpiralKinematics(ctx, r0);
    const age = (YOUNG_LIFE * random(seed, 200000 + Math.floor(i / nest), 10 + nest) + 20 * random(seed, 200000 + Math.floor(i / 9), 16) + 7 * random(seed, id, 10)) % YOUNG_LIFE, t = age / 20;
    const most = home ? GROUP_MAX : Math.max(10 * GROUP_MIN, GROUP_MAX * Math.min(1, gas.sigma('H2', bornR, bornPhi) / FULL_COLUMN));
    const mass = 1 / (1 - (1 - GROUP_MIN / most) * random(seed, id, 11));
    const fast = CLOUD_SPEED * speed * Math.sqrt(-2 * det.log(Math.max(1e-9, random(seed, id, 12)))), way = 2 * Math.PI * random(seed, id, 13);
    const om = kin.omega * rate, ka = kin.kappa * rate, old = age >= KNOT_LIFE, streams = old ? STREAMS : 1;
    const phase = bornPhi + kin.driftPerUnitTime * t, size = birthSize(GROUP_MIN * mass, normal(id, 40)) / k + LEAVE_SPEED * speed * Math.min(t, 1 / ka);
    const light = mass * wealth * Math.sqrt(gathered(gas, bornR, bornPhi)) * (1 - youngPlace(age).region) * lightPerFormed(age) / streams;
    for (let part = 0; part < streams; part++) {
      const own = old ? LEAVE_SPEED * speed * Math.sqrt(-2 * det.log(Math.max(1e-9, random(seed, id, 14 + 2 * part)))) : 0, a = 2 * Math.PI * random(seed, id, 15 + 2 * part);
      const [dr, ahead] = epicycle(om, ka, fast * det.cos(way) + own * det.cos(a), fast * det.sin(way) + own * det.sin(a), t);
      const r = Math.abs(r0 + dr), phi = phase - ctx.winding * ahead / Math.max(r0, .02), x = r * det.cos(phi), y = r * det.sin(phi), l = light * birthFactor(ctx, r0, x, y);
      const wide = old && part >= STREAMS / 2 ? Math.max(size, HAZE / k) : size, layer = height(r)[0];
      const z = standing(heights, normal(200000 + Math.floor(i / nest), 64), layer * k);
      rows.push(x, y, wide, old ? 0 : l, old ? l : 0);
      stars.push(6 + det.log10(Math.max(1, age)), evalYoungMidplaneZ(ctx, r, phi, x, y) + layer * z);
      const spread = Math.min(wide / layer, SECH2_RMS);
      stand.push(z, z * z + spread * spread);
      total[old ? 1 : 0]! += l;
    }
  }
  for (let i = 0; i < rows.length; i += 5) { rows[i + 3]! /= total[0]! || 1; rows[i + 4]! /= total[1]! || 1; }
  const unsplit = Float32Array.from(rows);
  yield* split(rows, stars, stand, seed, k, ctx.hand);
  return { rows: unsplit, parts: Float32Array.from(rows), stars: Float32Array.from(stars), stand: Float32Array.from(stand) };
}

function* split(rows: number[], stars: number[], stand: number[], seed: number, kpc: number, hand: 1 | -1): Generator<void, void> {
  const lightOf = (i: number) => rows[5 * i + 3]! + rows[5 * i + 4]!, order = Array.from({ length: rows.length / 5 }, (_, i) => i).sort((a, b) => lightOf(b) - lightOf(a));
  const at: [number, number, number] = [0, 0, 0];
  for (const [n, i] of order.slice(0, SPLIT).entries()) {
    if (n % COMPLEX === 0) yield;
    const [x, y, sigma, knot, skirt] = rows.slice(5 * i, 5 * i + 5) as [number, number, number, number, number],
      age = stars[2 * i]!, z = stars[2 * i + 1]!, [first, second] = [stand[2 * i]!, stand[2 * i + 1]!];
    const w = Array.from({ length: PARTS }, (_, j) => det.pow10(1.3 * random(seed, 9e6 + i, 70 + j))), sum = w.reduce((a, b) => a + b, 0);
    for (let j = 0; j < PARTS; j++) {
      memberPlace(seed, PARTS_ID + i, j, sigma * 1000 * kpc, det.pow10(age - 6), at);
      const o = j ? rows.length : 5 * i, q = j ? stars.length : 2 * i;
      [x + sigma * at[0], y + hand * sigma * at[1], sigma * (.16 + .4 * random(seed, 9e6 + i, 90 + j)), knot * w[j]! / sum, skirt * w[j]! / sum].forEach((v, c) => { rows[o + c] = v; });
      stars[q] = age; stars[q + 1] = z;
      stand[q] = first; stand[q + 1] = second;
    }
  }
}
