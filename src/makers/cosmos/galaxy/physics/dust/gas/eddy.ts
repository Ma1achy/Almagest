import * as det from '../../../../../../core/math/det';
import { defaultDustFieldParams, dustFieldUniform, inverseWeight } from '../field';
import { GAS_TABLE } from './grid/maps';
import { params as gasPriors } from '../../data/params';
import { columnSigma, fieldStretch } from '../../gas/flow/turbulence';
import { isAccepted } from '../../../generator';
import type { GalaxyStructureContext } from '../../../subsystems/galaxy-field';
import { GasParams } from './rows';

export interface VtIsm { alfvenMach?: number; drivingB?: number; localIsm?: number; localBubble?: number; softHaloEdge?: boolean }

// source: gamer.ts (350 pc eddy / 95 pc MW H2 rms height)
const EDDY_PER_HEIGHT = 3.7;
export function eddyDrive(g: Float32Array, topPeriod: number): [number, number] {
  const size = (i: number) => g[GasParams.float('profile') + 8 * i]! * EDDY_PER_HEIGHT / topPeriod,
    radius = (i: number) => g[GasParams.float('geom', 'rMin')]! * det.exp(g[GasParams.float('geom', 'lnSpan')]! * (i + .5) / GAS_TABLE);
  let k = 0;
  while (k < GAS_TABLE - 1 && size(k) < 1) k++;
  let j = k;
  while (j > 0 && radius(j) > radius(k) / 3) j--;
  const x = radius(j) / radius(k);
  return [radius(k), k ? Math.min(.9, Math.max(0, (size(j) - x) / (1 - x))) : 1];
}

// source: cloud/galaxy-real 129a8dc23, not the Milky Way, whose dust is fitted from within
export const hasLanes = (ctx: GalaxyStructureContext) => !!ctx.gas && !ctx.gas.tables.profiles.ring;

export function vtDustField(ctx: GalaxyStructureContext, ism: VtIsm, lutReady: boolean, gasParams?: Float32Array): Float32Array {
  const kpcPerUnit = ctx.gas?.tables.kpcPerUnit ?? 1;
  const fp = defaultDustFieldParams(kpcPerUnit, ctx.winding);
  const b = ism.drivingB ?? gasPriors.drivingB;
  const ma = ism.alfvenMach ?? gasPriors.alfvenMach;
  const external = ctx.gas && !ctx.gas.tables.profiles.ring;
  // source: Planck/Edenhofer dust gradients (~9% flatter than wide)
  fp.vertical = 1 / Math.sqrt(.846);
  if (external) fp.strength *= 1.4;
  // source: ESTIMATE, 1 eddy turnover (350 pc at 7 km/s = 49 Myr)
  fp.shear = 1.3;
  if (ctx.gas) {
    const g = ctx.gas.tables.profiles;
    fp.regime += inverseWeight(g.masses.stars, g.r25) ?? 0;
  }
  fp.regime *= fieldStretch(ma) / fieldStretch(gasPriors.alfvenMach);
  fp.strength *= columnSigma(10, b) / columnSigma(10, gasPriors.drivingB);
  if (gasParams && !lutReady) fp.drive = eddyDrive(gasParams, fp.topPeriod);
  if (!lutReady) fp.strength = 0;
  fp.flat = isAccepted(ctx.params);
  fp.hand = ctx.hand;
  if (hasLanes(ctx)) {
    fp.lanes = true;
    // source: 129a8dc23, the largest eddies live 49 Myr, 3.7 turnovers of the layer at the Sun, and are half that old on average
    fp.shear = 2.4;
    if (gasParams) fp.drive = eddyDrive(gasParams, fp.topPeriod);
  }
  return dustFieldUniform(fp);
}
