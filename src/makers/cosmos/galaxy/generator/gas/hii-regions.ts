import * as det from '../../../../../core/math/det';
import { lightSpeedCmS } from '../../../../../core/physics/constants';
import { starTeff } from '../../scene/regions/hii-clusters';
import { clusterSources } from '../../scene/regions/sources';
import { lineAbundance } from '../../physics/gas/light/line-abundance';
import { clusterGas } from '../../physics/cluster-gas';
import { clump, type SceneDust } from '../../physics/gas/birthplace';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import { nebularLines, stromgrenLogU } from '../../physics/gas/light/nebula';
import { PC_CM } from '../../physics/gas/light/ionisation';
import { clusterQ, ionisedDensity, MSUN_PC3_PER_H, spitzer } from '../../physics/nebular/regions/front';
import { leakedPhotons, leftByDust, regionPhotons } from '../../physics/nebular/regions/leaks';
import { LARSON_KMS } from '../../physics/nebular/regions/stir';
import type { ObRootDonor } from '../../subsystems/stars/star-clusters';
import {
  CLOUD_EFFICIENCY,
  CLOUD_N,
  COMPLEX_SIGMA,
  giantGas,
  HII_MIN_Q,
  regionOxygen,
  type HiiCluster,
  type HiiPopulation,
  type LineMix,
} from '../../scene/regions/hii-clusters';
import { hardShare, oldestMass, starMass } from '../../scene/regions/sources';
import { balanced } from '../../scene/regions/neighbours';

type V3 = [number, number, number];
const CLUMP_EFFICIENCY = 0.2;

const FILLING = 0.03;
const hottest = (massMsun: number, ageMyr: number) => Math.min(starMass(massMsun, 0.5), oldestMass(ageMyr));
function linesOf(c: HiiCluster): LineMix {
  const q = leftByDust(c.q), R = 1.4 * spitzer(c.q, CLOUD_N, c.ageMyr), n = ionisedDensity(q, R) / Math.sqrt(FILLING);
  const u = det.log10(q / (4 * Math.PI * det.whole((R * PC_CM), 2) * n * lightSpeedCmS));
  const ownGas = c.elements && lineAbundance(regionOxygen(c.logZ), c.elements);
  const at = (log10U: number, ageMyr: number, logZ: number | null) => {
    const l = nebularLines({ q: 1, log10U, oh: regionOxygen(logZ ?? 0), abundance: logZ === null ? undefined : ownGas, ageYr: 1e6 * Math.max(ageMyr, 0.1), neCm3: 10 });
    return [l.OIII5007 / l.Ha, l.NII6584 / l.Ha, (l.SII6716 + l.SII6731) / l.Ha] as const;
  };
  const own = c.massMsun - c.others.reduce((a, o) => a + o.massMsun, 0);
  const hot = Math.max(hottest(own, c.ageMyr), ...c.others.map(o => hottest(o.massMsun, o.ageMyr)));
  const o3 = at(u, c.ageMyr, c.logZ)[0] * Math.min(1, hardShare(starTeff(hot)) / hardShare(starTeff(hottest(1e4, c.ageMyr))));
  let level = u;
  while (level > -4 && at(level, c.ageMyr, c.logZ)[0] > o3) level -= 0.05;
  const [, n2, s2] = at(level, c.ageMyr, c.logZ), ref = at(stromgrenLogU(1e50, 10), 2, null), low = Math.min(n2 / ref[1], 8);
  return { high: Math.min(o3 / ref[0], 15), low, rim: c.elements ? s2 / ref[2] : low, edge: -1, mean: 1, meanLow: 1, log10U: u, n, o3, n2, s2: c.elements ? s2 : 0, hot };
}

export function hiiRegions(gas: AnalyticDiscGas, dust: SceneDust, donors: readonly ObRootDonor[], total?: number): HiiPopulation {
  const seed = gas.frame.params.seed >>> 0, clusters: HiiCluster[] = [], pc = 1 / (1000 * gas.kpcPerUnit);
  let q = 0, smoothQ = 0, smoothUsed = 0, smoothLeaked = 0, born = 0;
  const smooth = (c: { q: number; ageMyr: number }, n = 1) => { smoothQ += n * c.q; smoothUsed += n * regionPhotons(c); smoothLeaked += n * leakedPhotons(c); };
  for (const d of donors) {
    if (d.ageMyr > 12) continue;
    born += d.birthMsun;
    const slot = d.id.candidateIndex, key = 7919 * slot + 104729 * (d.id.generation ?? 0);
    const site = d.positionHr.map((x, a) => x - d.movedHr[a]!) as V3;
    const cloudPc = det.cbrt(d.birthMsun / CLOUD_EFFICIENCY / (CLOUD_N * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI);
    const here: HiiCluster[] = [];
    const { left, drawn, sources } = clusterSources(d, seed, key);
    for (const { k, m, i, age, now, nPeak } of sources) {
      const place = clump(dust, seed, i, site, pc, [{ n: 24, scatter: k ? COMPLEX_SIGMA : 4, width: 5 }, { n: 12, scatter: 4, width: 1.5 }]);
      const birth = clusterGas(gas.tables.profiles, det.hypot(site[0], site[1]) * gas.kpcPerUnit, Math.max(0, age) / 1000, i);
      here.push({ ...birth && { elements: birth.elements }, key: i, others: [],
        id: `${slot}.${d.id.generation ?? 0}.${k}`, massMsun: m, ageMyr: age, q: now,
        logZ: birth ? birth.oh - regionOxygen(0) : d.logZSolar,
        centre: place.map((x, a) => x + d.movedHr[a]!) as V3, cloudAt: site, cloudPc, eddy: LARSON_KMS,
        nPeak, sigmaPc: det.cbrt(m / CLUMP_EFFICIENCY / (nPeak * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI) });
    }
    here.sort((a, b) => b.q - a.q);
    const regions: HiiCluster[] = [], size = (c: HiiCluster) => spitzer(c.q, CLOUD_N, c.ageMyr);
    for (const c of here) {
      const host = regions.find(r => det.hypot(...r.centre.map((x, a) => x - c.centre[a]!)) / pc < 2 * (size(r) + size(c)));
      if (host) { host.q += c.q; host.massMsun += c.massMsun; host.others.push(c); } else regions.push(c);
    }
    const bright = regions.filter(r => r.q >= HII_MIN_Q);
    if (bright.length) bright.reduce((a, b) => size(b) > size(a) ? b : a).cloudGas = giantGas(cloudPc)
      + bright.reduce((s, c) => s + det.pow((2 * Math.PI), 1.5) * c.nPeak * det.whole(c.sigmaPc, 3), 0);
    for (const r of regions) if (r.q >= HII_MIN_Q) clusters.push(r); else smooth(r);
    const rest = clusterQ(left, d.ageMyr);
    q += drawn + rest;
    if (rest > 0) { const n = Math.max(1, rest / HII_MIN_Q); smooth({ q: rest / n, ageMyr: d.ageMyr }, n); }
  }
  for (const c of clusters) c.lines = linesOf(c);
  const mass = clusters.reduce((a, c) => a + c.massMsun, 0), leaked = clusters.reduce((a, c) => a + leakedPhotons(c), 0);
  const all = { clusters, q, smoothQ, smoothUsed, smoothLeaked, diffuseQ: leaked + smoothLeaked, usedQ: clusters.reduce((a, c) => a + regionPhotons(c), 0), mass, massShare: mass / Math.max(born, 1) };
  return total === undefined ? all : balanced(all, total, leaked);
}
