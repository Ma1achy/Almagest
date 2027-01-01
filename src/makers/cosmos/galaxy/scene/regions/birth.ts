import * as det from '../../../../../core/math/det';
import { random } from '../../physics/gas/clouds';

// source: ESTIMATE, recalled largest young MW clusters (Msun)
export const CLUSTER_MIN = 100, CLUSTER_MAX = 1e5;
// source: Approximate ionising photon rate of one O7 star.
export const HII_MIN_Q = 1e49;
// source: ESTIMATE, <14 Myr cloud life
export const SPREAD_MYR = 3;
/**
 * Peak density of the birth cloud, cm^-3: log-normal about 550, sigma 0.85, so 95% lie in 100-3000, the
 * range that brackets the measured n_e D = 630 cm^-3 pc of Galactic regions (Hunt & Hirashita 2009 [R]).
 */
export const BIRTH_N = 550, BIRTH_SIGMA = 0.85;
// source: Urquhart+2014 sec. 5.2 (0.15)
export const CLUMP_EFFICIENCY = 0.15;
/**
 * The giant cloud a complex formed in, shared by its clusters: mean density 100 H per cm^3 (a 40 pc cloud of 100 Msun/pc^2
 * [D]) and 0.05 of its mass in stars (Milky Way star-forming clouds 0.02-0.08, Murray 2011 [M, recalled]).
 */
export const CLOUD_N = 100;
export const CLOUD_EFFICIENCY = 0.05;

export const normal = (seed: number, i: number, lane: number) =>
  Math.sqrt(-2 * det.log(Math.max(1e-9, random(seed, i, lane)))) * det.cos(2 * Math.PI * random(seed, i, lane + 1));

export function clusterMass(total: number, k: number) {
  const top = Math.min(CLUSTER_MAX, total);
  if (top <= CLUSTER_MIN) return 0;
  const A = total / det.log(top / CLUSTER_MIN);
  return 1 / ((k + 0.5) / A + 1 / top);
}
