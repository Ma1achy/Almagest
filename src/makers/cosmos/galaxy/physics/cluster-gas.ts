import { normal } from '../../../../universe/census/chance';
import { birthGas } from './birth-gas';
import type { GasProfiles } from './gas/profiles';

// source: local abundance dispersion of H II regions, e.g. Esteban et al. (from memory, 0.05 dex prior)
export function clusterGas(profiles: GasProfiles, radiusKpc: number, ageGyr: number, cluster: number) {
  const scatterDex = .05 * normal({ lo: cluster, hi: profiles.masses.seed }, 0);
  return birthGas(profiles, radiusKpc, ageGyr, scatterDex);
}
