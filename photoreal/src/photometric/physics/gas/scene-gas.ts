/** The gas a shell or a dust column meets, on the CPU: the disc's mean density, and the field of clumps the march draws on it. */
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { vtDustField } from '../../volume/fill-tables';
import type { DustFieldParams } from '../dust/field';
import type { AnalyticDiscGas } from './gas-field';
import { verticalAt } from './vertical';

/** Msun per pc^3 of one hydrogen atom per cm^3, helium included. */
const MSUN_PC3_PER_H = 1.4 * 1.67356e-24 * 3.0856776e18 ** 3 / 1.98847e33;
/** Mean gas density at a place in scene units, H per cm^3. */
export type SceneMean = (p: readonly [number, number, number]) => number;

export function sceneDust(ctx: GalaxyStructureContext): DustFieldParams {
  const f = vtDustField(ctx, ctx.params, true);
  return { topPeriod: f[0]!, ratio: f[1]!, shear: f[2]!, vertical: f[3]!, strength: f[4]!, core: f[5]!, regime: f[6]!,
    phase: [f[8]!, f[9]!, f[10]!] } as unknown as DustFieldParams;
}
export function discMean(ctx: GalaxyStructureContext, gas: AnalyticDiscGas): SceneMean {
  return p => {
    const r = Math.hypot(p[0], p[1]) * gas.kpcPerUnit, phi = Math.atan2(p[1], p[0]), v = verticalAt(gas.tables.vertical, r);
    const z = (p[2] - evalYoungMidplaneZ(ctx, r / gas.kpcPerUnit, phi)) * 1000 * gas.kpcPerUnit;
    const layer = (sigma: number, h: number) => sigma / (Math.sqrt(2 * Math.PI) * h) * Math.exp(-0.5 * (z / h) ** 2);
    return (layer(gas.sigma('H2', r, phi), v.H2.rms) + layer(gas.sigma('HI', r, phi), v.HI.rms)) / MSUN_PC3_PER_H;
  };
}
