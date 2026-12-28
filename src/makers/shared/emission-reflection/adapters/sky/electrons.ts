import type { GasCloudRecord } from '../../records';

export function electronDensityOf(r: GasCloudRecord): number {
  if (r.electronDensityCm3 !== undefined) return Math.max(0, r.electronDensityCm3);
  switch (r.gasKind) {
    case 'cold-atomic':
      return 3e-4 * r.hydrogenDensityCm3;
    case 'molecular':
      return 1e-6 * r.hydrogenDensityCm3;
    case 'ionised':
    case 'hot-halo':
      return 1.0977 * r.hydrogenDensityCm3;
    case 'shocked':
      return 0.8 * r.hydrogenDensityCm3;
  }
}
