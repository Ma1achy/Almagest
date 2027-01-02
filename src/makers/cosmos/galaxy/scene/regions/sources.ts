import * as det from '../../../../../core/math/det';
import { random } from '../../physics/gas/clouds';
import { clusterQ } from '../../physics/nebular/regions/front/photons';
import type { ObRootDonor } from '../../subsystems/stars/star-clusters';
import { CLUSTER_MIN, HII_MIN_Q, SPREAD_MYR, BIRTH_N, BIRTH_SIGMA, normal, clusterMass } from './birth';
import type { Cluster } from './population';

export const starMass = (massMsun: number, rank: number) => 8 * det.pow((massMsun / 100 / rank), (1 / 1.35));
export function ranks(c: Cluster) {
  if (c.drawn === undefined) return (k: number) => k + 0.5;
  let sum = 0, at = -1;
  return (k: number) => { while (at < k) sum -= det.log(Math.max(1e-9, 1 - random(c.drawn!, c.key, 40000 + ++at))); return sum; };
}
// source: Inverse of oldestMass, age in Myr.
export const lifetime = (m: number) => 3 * det.pow((Math.min(m, 120) / 120), -0.75);
export const oldestMass = (ageMyr: number) => 120 * det.pow((Math.max(ageMyr, 3) / 3), (-1 / 0.75));
// source: cloud/nebula-physics (docs/objects/nebula-physics.md, correction 8)
export const o3Edge = (teff: number, log10U: number) => {
  const T = [30000, 32000, 36000, 40000, 45000, 50000], E = [1, 0.62, 0.42, 0.24, 0.11, 0.05], x = Math.min(50000, Math.max(30000, teff));
  const i = Math.min(4, Math.max(0, T.findIndex(v => v >= x) - 1));
  return Math.min(0.95, Math.max(0.03, (E[i]! + (E[i + 1]! - E[i]!) * (x - T[i]!) / (T[i + 1]! - T[i]!)) * det.pow10((-0.45 * (log10U + 2.3)))));
};
export const hardShare = (teff: number) => {
  const n = (eV: number) => { const x = eV / (8.617e-5 * teff); return (x * x + 2 * x + 2) * det.exp(-x); };
  return n(35.1) / n(13.6);
};

export function clusterSources(d: ObRootDonor, seed: number, key: number) {
  const sources = [];
  let left = d.birthMsun, drawn = 0;
  for (let k = 0; k < 400 && left > CLUSTER_MIN; k++) {
    const m = Math.min(left, clusterMass(d.birthMsun, k));
    if (clusterQ(m, 1) < HII_MIN_Q) break;
    left -= m;
    const i = 1e6 + 512 * key + k, age = d.ageMyr - SPREAD_MYR * random(seed, i, 0), now = clusterQ(m, age);
    drawn += now;
    if (now < 1e-3 * HII_MIN_Q) continue;
    const nPeak = BIRTH_N * det.exp(BIRTH_SIGMA * Math.min(2.5, Math.max(-2.5, normal(seed, i, 1))));
    sources.push({ k, m, i, age, now, nPeak });
  }
  return { left, drawn, sources };
}
