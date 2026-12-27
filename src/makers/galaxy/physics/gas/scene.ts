/** The mean gas a shell or a dust column meets, on the CPU. The clumps the march draws on it: birthplace.ts sceneField. */
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import type { AnalyticDiscGas } from './field';
import { verticalAt } from './flow/vertical';

/** Msun per pc^3 of one hydrogen atom per cm^3, helium included. */
const MSUN_PC3_PER_H = 1.4 * 1.67356e-24 * 3.0856776e18 ** 3 / 1.98847e33;
/** Mean gas density at a place in scene units, H per cm^3. */
export type SceneMean = (p: readonly [number, number, number]) => number;

export function discMean(ctx: GalaxyStructureContext, gas: AnalyticDiscGas): SceneMean {
  return p => {
    const r = Math.hypot(p[0], p[1]) * gas.kpcPerUnit, phi = Math.atan2(p[1], p[0]), v = verticalAt(gas.tables.vertical, r);
    const z = (p[2] - evalYoungMidplaneZ(ctx, r / gas.kpcPerUnit, phi, p[0], p[1])) * 1000 * gas.kpcPerUnit;
    const layer = (sigma: number, h: number) => sigma / (Math.sqrt(2 * Math.PI) * h) * Math.exp(-0.5 * (z / h) ** 2);
    return (layer(gas.sigma('H2', r, phi), v.H2.rms) + layer(gas.sigma('HI', r, phi), v.HI.rms)) / MSUN_PC3_PER_H;
  };
}
