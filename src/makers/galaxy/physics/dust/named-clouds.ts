// Named clouds: measured clouds, placed one by one instead of by statistics.
// A galaxy's own largest clouds are not among them: they are the peaks of the
// dust field where the gas maps hold much molecular gas. Drawn as 64 bodies of
// their own they lay on the arms as short dark dashes.
//
//   * In a scene with the Sun (`localBubble` > 0), the nearby complexes at
//     their measured distance, sky size and Planck A_V (physics/data/
//     local-ism.json): the march's analytic screens, now part of the density.
//
// Each is a 3D Gaussian ellipsoid or an Edenhofer mixture. Its dust mass is taken out of the
// clumped map around it (gas-maps.ts), so the clumped mean is unchanged and
// the clouds are structure, not extra dust. dust-density.wgsl reads four
// vec4 rows per cloud:
//   [4 k]     centre xyz (scene units), w dust mass: integral of tau_V per
//             scene unit over the volume (tau_V scene unit^2)
//   [4 k + 1] unit major axis, w its sigma (scene units); largest sigma
//   [4 k + 2] unit second axis, w sigma
//   [4 k + 3] unit third axis, w sigma
import { localParents, type Complex } from '../../subsystems/local-ism';
import { radialPair, type AnalyticDiscGas } from '../gas/field';
import { KAPPA_D } from '../gas/light/metallicity';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';

export interface NamedCloud {
  centre: [number, number, number];
  /** Dust mass, tau_V scene unit^2. */
  mass: number;
  /** Unit axes, major first, and their sigmas (scene units). */
  axes: [number[], number[], number[]];
  sigma: [number, number, number];
  /** Gas mass (Msun) and galactocentric radius (kpc), for the books. */
  gasMsun: number;
  rKpc: number;
  name: string;
  parts?: Complex['parts'];
}

function localComplexes(gas: AnalyticDiscGas, k: number): NamedCloud[] {
  return localParents(k).map(c => {
    const r = Math.hypot(c.centre[0], c.centre[1]) * k;
    const dg = radialPair(gas.tables, r).dg;
    return { ...c, gasMsun: dg ? c.mass * k * k * 1e6 / (KAPPA_D * dg) : 0, rKpc: r };
  });
}

/** The scene's named clouds (scene units): in a scene with the Sun, the measured complexes round it. Elsewhere none. */
export function namedClouds(gas: AnalyticDiscGas, ctx: GalaxyStructureContext = gas.frame): NamedCloud[] {
  return (ctx.params.localBubble ?? 0) > 0 ? localComplexes(gas, gas.tables.kpcPerUnit) : [];
}
