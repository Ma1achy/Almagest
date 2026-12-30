import { nextTurn } from '../../../../../../core/workers/turn';
import type { GalaxyLaws } from '../../../laws/face';
import type { Vec3Kpc } from '../../../laws/types';
import { params } from '../../data/params';
import { sceneDust, sceneField } from '../../gas/birthplace';
import { birthGas, discMean, frontReach, giantGas, lineMix } from '../../../scene/regions/hii-clusters';
import { BIRTH_N, BIRTH_SIGMA, CLOUD_EFFICIENCY, CLUMP_EFFICIENCY, normal } from '../../../scene/regions/birth';
import type { HiiCluster } from '../../../scene/regions/population';
import type { NebulaNear } from '../gives';
import { MSUN_PC3_PER_H, octDirection, type FrontAsk } from './front-ask';

// source: e0d9805e3 makers/galaxy/scene/hii-clusters.ts, one cluster of the census in the place where it was born
function clusterOf(child: NebulaNear, centre: HiiCluster['centre']): HiiCluster {
  const massMsun = child.massMsun ?? 1000, key = child.seed;
  const nPeak = BIRTH_N * Math.exp(BIRTH_SIGMA * Math.min(2.5, Math.max(-2.5, normal(child.seed, 1, 1))));
  return {
    id: child.address, key, centre, massMsun, ageMyr: child.ageMyr ?? 1, q: child.ionisingPhotonsPerS ?? 0,
    logZ: (child.oxygenOh12 ?? params.solarOH) - params.solarOH,
    nPeak, sigmaPc: Math.cbrt(massMsun / CLUMP_EFFICIENCY / (nPeak * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI),
    cloudAt: centre, cloudPc: Math.cbrt(massMsun / CLOUD_EFFICIENCY / (giantGas(1) * MSUN_PC3_PER_H)), others: [], eddy: 1,
  };
}

const DIRECTIONS = 24, RADII = 24, LEAST_PC = .05, AT_ONCE = 256;

export async function gasAtBirth(laws: GalaxyLaws, child: NebulaNear, atKpc: Vec3Kpc): Promise<FrontAsk | undefined> {
  const { structure } = laws, gas = structure.gas;
  if (!gas) return;
  const pc = 1000 * gas.kpcPerUnit, centre = atKpc.map(x => 1000 * x / pc) as HiiCluster['centre'], cluster = clusterOf(child, centre);
  const { density } = birthGas(cluster, pc, sceneField(sceneDust(structure)), discMean(structure, gas));
  const { edge, mean, meanLow } = lineMix(cluster), farPc = frontReach(cluster), ln = new Float32Array(DIRECTIONS ** 2 * RADII);
  for (let i = 0; i < ln.length; i++) {
    if (i % AT_ONCE === 0) await nextTurn();
    const d = octDirection(i % DIRECTIONS, Math.floor(i / DIRECTIONS) % DIRECTIONS, DIRECTIONS), r = LEAST_PC * (farPc / LEAST_PC) ** ((Math.floor(i / DIRECTIONS ** 2) + .5) / RADII);
    ln[i] = Math.log(Math.max(1e-4, density(d, r, 3.5 / DIRECTIONS * r)));
  }
  return { photonsPerS: cluster.q, ageMyr: Math.max(cluster.ageMyr, .02), farPc, leastPc: LEAST_PC, dustToGas: 10 ** cluster.logZ, directions: DIRECTIONS, radii: RADII, edge, mean, meanLow, ln };
}
