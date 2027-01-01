import * as det from '../../../../../core/math/det';
import { parsecCm, solarMassG } from '../../../../../core/physics/constants';
import { type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { evalYoungMidplaneZ } from '../../subsystems/disc/warp';
import type { AnalyticDiscGas } from './field';
import { verticalAt } from './flow/vertical';

// source: One hydrogen atom per cm³ with helium included, in solar masses per pc³.
const MSUN_PC3_PER_H = 1.4 * 1.67356e-24 * det.whole(parsecCm, 3) / solarMassG;
export type SceneMean = (p: readonly [number, number, number]) => number;

export function discMean(ctx: GalaxyStructureContext, gas: AnalyticDiscGas): SceneMean {
  return p => {
    const r = det.hypot(p[0], p[1]) * gas.kpcPerUnit, phi = det.atan2(p[1], p[0]), v = verticalAt(gas.tables.vertical, r);
    const z = (p[2] - evalYoungMidplaneZ(ctx, r / gas.kpcPerUnit, phi, p[0], p[1])) * 1000 * gas.kpcPerUnit;
    const layer = (sigma: number, h: number) => sigma / (Math.sqrt(2 * Math.PI) * h) * det.exp(-0.5 * det.whole((z / h), 2));
    return (layer(gas.sigma('H2', r, phi), v.H2.rms) + layer(gas.sigma('HI', r, phi), v.HI.rms)) / MSUN_PC3_PER_H;
  };
}
