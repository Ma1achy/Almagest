import * as det from '../../../../../../core/math/det';
import { nextTurn } from '../../../../../../core/workers/turn';
import type { GalaxyLaws } from '../../../laws/face';
import type { Vec3Kpc } from '../../../laws/types';
import { params } from '../../data/params';
import { sceneDust, sceneField } from '../../gas/birthplace';
import { birthGas, discMean, frontReach, giantGas, lineMix } from '../../../scene/regions/hii-clusters';
import { BIRTH_N, BIRTH_SIGMA, CLOUD_EFFICIENCY, CLUMP_EFFICIENCY, normal } from '../../../scene/regions/birth';
import type { HiiCluster } from '../../../scene/regions/population';
import type { NebulaNear } from '../gives';
import { boundEddy } from './stir';
import { MSUN_PC3_PER_H, octDirection, type FrontAsk } from './front/ask';

// source: e0d9805e3 makers/galaxy/scene/hii-clusters.ts, one cluster of the census in the place where it was born
function clusterOf(child: NebulaNear, centre: HiiCluster['centre']): HiiCluster {
  const massMsun = child.massMsun ?? 1000, key = child.seed;
  const nPeak = BIRTH_N * det.exp(BIRTH_SIGMA * Math.min(2.5, Math.max(-2.5, normal(child.seed, 1, 1)))), cloudPc = det.cbrt(massMsun / CLOUD_EFFICIENCY / (giantGas(1) * MSUN_PC3_PER_H));
  return {
    id: child.address, key, centre, massMsun, ageMyr: child.ageMyr ?? 1, q: child.ionisingPhotonsPerS ?? 0,
    logZ: (child.oxygenOh12 ?? params.solarOH) - params.solarOH,
    nPeak, sigmaPc: det.cbrt(massMsun / CLUMP_EFFICIENCY / (nPeak * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI),
    cloudAt: centre, cloudPc, others: [], eddy: boundEddy(massMsun / CLOUD_EFFICIENCY / (Math.PI * (cloudPc * cloudPc))),
  };
}

const LEAST_PC = .05, AT_ONCE = 256;
// source: OURS, two texels of the front to a reading of its gas; a reading takes 14 us, so the widest front waits 3 s for them
export const birthReadings = (side: number) => ({ directions: Math.max(24, side / 2), radii: Math.max(24, 3 * side / 8) });

export async function gasAtBirth(laws: GalaxyLaws, child: NebulaNear, atKpc: Vec3Kpc, { directions, radii } = birthReadings(0)): Promise<FrontAsk | undefined> {
  const { structure } = laws, gas = structure.gas;
  if (!gas) return;
  const pc = 1000 * gas.kpcPerUnit, centre = atKpc.map(x => 1000 * x / pc) as HiiCluster['centre'], cluster = clusterOf(child, centre);
  const { density, at, sigma, peak, giantAt, giantPeak, wide } = birthGas(cluster, pc, sceneField(sceneDust(structure)), discMean(structure, gas));
  const { edge, mean, meanLow } = lineMix(cluster), farPc = frontReach(cluster), ln = new Float32Array((directions * directions) * radii);
  for (let i = 0; i < ln.length; i++) {
    if (i % AT_ONCE === 0) await nextTurn();
    const d = octDirection(i % directions, Math.floor(i / directions) % directions, directions), r = LEAST_PC * det.pow((farPc / LEAST_PC), ((Math.floor(i / (directions * directions)) + .5) / radii));
    ln[i] = det.log(Math.max(1e-4, density(d, r, 3.5 / directions * r)));
  }
  return {
    photonsPerS: cluster.q, ageMyr: Math.max(cluster.ageMyr, .02), farPc, leastPc: LEAST_PC,
    dustToGas: det.pow10(cluster.logZ), directions, radii, edge, mean, meanLow, ln,
    seed: child.seed, massMsun: cluster.massMsun, eddyKmS: cluster.eddy,
    clouds: { atPc: at, sigmaPc: sigma, peakCm3: peak, giantAtPc: giantAt, widePc: wide, giantCm3: giantPeak },
  };
}
