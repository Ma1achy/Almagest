import * as det from '../../../../../core/math/det';
import { clusterQ } from '../../physics/nebular/regions/front/photons';
import { HII_MIN_Q, normal } from './birth';
import type { Cluster, HiiCluster } from './population';
import { oldestMass, ranks, starMass } from './sources';

type V3 = [number, number, number];

// source: ESTIMATE, Portegies Zwart+2010 recalled (1-3 pc)
export const CLUSTER_PC = 1;
const CLUSTER_STARS = 24;
// source: Kroupa IMF; ESTIMATE Ekstroem+2012 recalled (<20%) and L(m)
function starsOf(c: Cluster, massMsun: number, seed: number, hand: 1 | -1) {
  const above8 = massMsun / 100, dead = oldestMass(c.ageMyr), rank = ranks(c);
  const stars: { at: V3; light: number }[] = [];
  let sum = 0, total = 22.8 * above8;
  for (let k = 0; k < (c.drawn === undefined ? above8 + 0.5 : 4000) && k < 4000; k++) {
    const m = starMass(massMsun, rank(k));
    if (m > dead) continue;
    if (c.drawn !== undefined && m < 8) break;
    const light = det.pow(Math.min(m, 120), 1.6);
    total += light;
    if (stars.length >= CLUSTER_STARS) continue;
    sum += light;
    stars.push({ light, at: [0, 1, 2].map(a => (a === 1 ? hand : 1) * CLUSTER_PC * normal(seed, c.key, 10 + 8 * k + 2 * a)) as V3 });
  }
  return { stars: stars.map(s => ({ at: s.at, light: s.light / total })), share: total > 0 ? sum / total : 0 };
}
export function clusterStars(c: HiiCluster, seed: number, pcPerUnit: number, hand: 1 | -1 = 1) {
  const own = c.massMsun - c.others.reduce((a, o) => a + o.massMsun, 0), stars: { at: V3; light: number; key: number }[] = [];
  let share = 0;
  for (const [o, mass] of [[c, own] as const, ...c.others.map(o => [o, o.massMsun] as const)]) {
    if (clusterQ(mass, o.ageMyr) < HII_MIN_Q) continue;
    const part = starsOf(o, mass, seed, hand), w = mass / c.massMsun;
    share += w * part.share;
    for (const s of part.stars) stars.push({ key: o.key, light: w * s.light, at: s.at.map((x, a) => x + (o.centre[a]! - c.centre[a]!) * pcPerUnit) as V3 });
  }
  return { stars, share };
}
