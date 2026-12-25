/**
 * The regions of the accepted pictures (23 December showcase): the old complexes' own clusters, with smooth birth clouds laid on
 * the disc's gas. Nothing is gathered out of the disc, so its dust stays where the picture has it, and fronts of one complex that
 * run into each other make one region. Fields that the old engine did not have hold the value that changes nothing.
 */
import { random } from '../../physics/gas/clouds';
import { clump, type SceneDust } from '../../physics/gas/birthplace';
import type { AnalyticDiscGas } from '../../physics/gas/gas-field';
import { clusterQ, MSUN_PC3_PER_H, spitzer } from '../../physics/nebular/front';
import { leakedPhotons, regionPhotons } from '../../physics/nebular/leaks';
import { LARSON_KMS } from '../../physics/nebular/stir';
import type { ObRootDonor } from '../../subsystems/star-clusters';
import { balanced, BIRTH_N, BIRTH_SIGMA, CLOUD_EFFICIENCY, CLOUD_N, CLUSTER_MIN, clusterMass, COMPLEX_SIGMA, giantGas, HII_MIN_Q, normal, SPREAD_MYR, type HiiCluster, type HiiPopulation } from '../../volume/hii-clusters';

type V3 = [number, number, number];
/** Share of a cluster's own clump that became stars. */
const CLUMP_EFFICIENCY = 0.2;

export function hiiRegions(gas: AnalyticDiscGas, dust: SceneDust, donors: readonly ObRootDonor[], total?: number): HiiPopulation {
  const seed = gas.frame.params.seed >>> 0, clusters: HiiCluster[] = [], pc = 1 / (1000 * gas.kpcPerUnit);
  let q = 0, smoothQ = 0, smoothUsed = 0, smoothLeaked = 0, born = 0;
  const smooth = (c: { q: number; ageMyr: number }, n = 1) => { smoothQ += n * c.q; smoothUsed += n * regionPhotons(c); smoothLeaked += n * leakedPhotons(c); };
  for (const d of donors) {
    if (d.ageMyr > 12) continue;
    born += d.birthMsun;
    const slot = d.id.candidateIndex, key = 7919 * slot + 104729 * (d.id.generation ?? 0);
    const site = d.positionHr.map((x, a) => x - d.movedHr[a]!) as V3;
    const cloudPc = Math.cbrt(d.birthMsun / CLOUD_EFFICIENCY / (CLOUD_N * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI);
    const here: HiiCluster[] = [];
    let left = d.birthMsun, drawn = 0;
    for (let k = 0; k < 400 && left > CLUSTER_MIN; k++) {
      const m = Math.min(left, clusterMass(d.birthMsun, k));
      if (clusterQ(m, 1) < HII_MIN_Q) break;
      left -= m;
      const i = 1e6 + 512 * key + k, age = d.ageMyr - SPREAD_MYR * random(seed, i, 0), now = clusterQ(m, age);
      drawn += now;
      if (now < 1e-3 * HII_MIN_Q) continue;
      const nPeak = BIRTH_N * Math.exp(BIRTH_SIGMA * Math.min(2.5, Math.max(-2.5, normal(seed, i, 1))));
      const place = clump(dust, seed, i, site, pc, [{ n: 24, scatter: k ? COMPLEX_SIGMA : 4, width: 5 }, { n: 12, scatter: 4, width: 1.5 }]);
      here.push({ key: i, others: [], id: `${slot}.${d.id.generation ?? 0}.${k}`, massMsun: m, ageMyr: age, q: now, logZ: d.logZSolar,
        centre: place.map((x, a) => x + d.movedHr[a]!) as V3, cloudAt: site, cloudPc, eddy: LARSON_KMS,
        nPeak, sigmaPc: Math.cbrt(m / CLUMP_EFFICIENCY / (nPeak * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI) });
    }
    // Fronts that run into each other make one region round the brightest cluster, as catalogues count them.
    here.sort((a, b) => b.q - a.q);
    const regions: HiiCluster[] = [], size = (c: HiiCluster) => spitzer(c.q, CLOUD_N, c.ageMyr);
    for (const c of here) {
      const host = regions.find(r => Math.hypot(...r.centre.map((x, a) => x - c.centre[a]!)) / pc < 2 * (size(r) + size(c)));
      if (host) { host.q += c.q; host.massMsun += c.massMsun; host.others.push(c); } else regions.push(c);
    }
    const bright = regions.filter(r => r.q >= HII_MIN_Q);
    if (bright.length) bright.reduce((a, b) => size(b) > size(a) ? b : a).cloudGas = giantGas(cloudPc)
      + bright.reduce((s, c) => s + (2 * Math.PI) ** 1.5 * c.nPeak * c.sigmaPc ** 3, 0);
    for (const r of regions) if (r.q >= HII_MIN_Q) clusters.push(r); else smooth(r);
    const rest = clusterQ(left, d.ageMyr);
    q += drawn + rest;
    if (rest > 0) { const n = Math.max(1, rest / HII_MIN_Q); smooth({ q: rest / n, ageMyr: d.ageMyr }, n); }
  }
  const mass = clusters.reduce((a, c) => a + c.massMsun, 0), leaked = clusters.reduce((a, c) => a + leakedPhotons(c), 0);
  const all = { clusters, q, smoothQ, smoothUsed, smoothLeaked, diffuseQ: leaked + smoothLeaked, usedQ: clusters.reduce((a, c) => a + regionPhotons(c), 0), mass, massShare: mass / Math.max(born, 1) };
  return total === undefined ? all : balanced(all, total, leaked);
}
