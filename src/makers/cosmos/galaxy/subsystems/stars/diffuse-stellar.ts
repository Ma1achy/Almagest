import { SCENE_RD } from '../../../../../core/physics/dynamics/units';
import type { catalogueStars } from '../../generator/diffuse-stellar';
import { solveVertical } from '../../physics/gas/flow/vertical';
import type { GalaxyStructureContext } from '../galaxy-field';
import { stellarPlan } from './diffuse/allocation';
import { discHeight } from './diffuse/disc';

export function settleDisc(ctx: GalaxyStructureContext, samples: number, exact: boolean,
  light: Parameters<typeof stellarPlan>[4], catalogue?: typeof catalogueStars): void {
  const gas = ctx.gas;
  if (!gas || samples <= 0 || light.diffuse <= 0) return;
  const plan = stellarPlan(ctx, samples, ctx.params.intrinsicLum1e6LsunR * light.diffuse, exact, light, catalogue);
  const height = discHeight(plan);
  if (height === undefined) return;
  gas.tables.vertical = solveVertical(gas.model, gas.tables.profiles, height * gas.kpcPerUnit * 1000);
  gas.referenceDensity = gas.dustRho(SCENE_RD, 0, 0);
}
