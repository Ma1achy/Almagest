import * as det from '../../../../../core/math/det';
import type { GalaxyLaws } from '../face';

export function potentialAtPointKm2S2(laws: GalaxyLaws, rKpc: number, zKpc: number): number {
  const safeR = Math.max(1e-4, rKpc);
  return (
    laws.contractedHalo.potential(safeR, zKpc) +
    laws.potential.stars.potential(safeR, zKpc) +
    laws.potential.gas.potential(safeR, zKpc) +
    laws.potential.bulge.potential(det.hypot(safeR, zKpc))
  );
}
