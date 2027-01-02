import type { Vector3 } from '../../../../core/math/vec';
import { SCENE_RD } from '../../../../core/physics/dynamics/units';
import { KAPPA_D } from '../../../../makers/cosmos/galaxy/physics/gas/light/metallicity';
import { sandwich } from '../../../../makers/cosmos/galaxy/physics/dust-budget';
import type { GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';

export interface DustColumn { readonly share: number; readonly depthV: number; readonly spread: number }

// source: makers/cosmos/galaxy/physics/dust-budget.ts absorbedLuminosity, the dust of each ring of the record before an exponential disc of stars
export function dustColumns({ gas, units }: GalaxyStructureContext): DustColumn[] {
  if (!gas) return [];
  const { rings, mH2, ep, dustMass, epHeight, vertical } = gas.tables, discKpc = SCENE_RD * units.kpcPerUnit;
  const light = rings.map(({ lo, hi }) => (1 + lo / discKpc) * Math.exp(-lo / discKpc) - (1 + hi / discKpc) * Math.exp(-hi / discKpc)), whole = light.reduce((sum, x) => sum + x, 0);
  return rings.map(({ lift, mH2: molecular, mHI, coldMean, dg, lo, hi }, i) => {
    const lifted = mH2 > 0 ? ep * dustMass * lift * molecular / mH2 : 0, dust = (1 - ep) * dg * (mHI * coldMean + molecular) + lifted;
    return { share: light[i]! / whole, depthV: KAPPA_D * dust / (Math.PI * 1e6 * (hi ** 2 - lo ** 2)), spread: dust ? Math.min(1, lifted * 1000 * epHeight / (dust * vertical.hStarPc)) : 0 };
  });
}

// source: Rybicki and Lightman (1979) section 1.7, light that also scatters is lost as if through the square root of the lost share of the depth
export const escapeEstimate = (columns: readonly DustColumn[], extinction: Vector3, albedo: Vector3): Vector3 =>
  [0, 1, 2].map(c => columns.length ? columns.reduce((sum, { share, depthV, spread }) =>
    sum + share * sandwich(depthV * extinction[c]! * Math.sqrt(1 - albedo[c]!), spread), 0) : 1) as Vector3;
