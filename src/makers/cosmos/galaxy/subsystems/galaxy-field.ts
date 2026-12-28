import { AnalyticDiscGas } from '../physics/gas/field';
import { unevenTable } from '../physics/gas/flow/uneven';
import { verticalAt } from '../physics/gas/flow/vertical';
import type { ProceduralGalaxyParams } from '../types';
import { spiralArmAngleAtR, type GalaxyStructureContext } from './disc-pattern';
import { discPattern } from './disc/pattern';

export * from './disc-pattern';
export * from './disc/warp';
export * from './disc/stellar-response';

export function buildGalaxyStructureContext(given: ProceduralGalaxyParams, isolated = true, patternOnly = false): GalaxyStructureContext {
  const { ctx, model } = discPattern(given, isolated, patternOnly);
  if (!patternOnly && ctx.equilibriumGas && model.profiles) {
    ctx.superbubbles = [];
    ctx.gas = new AnalyticDiscGas(model, model.profiles, ctx);
    const uneven = unevenTable(ctx, kpc => verticalAt(ctx.gas!.tables.vertical, kpc).H2.rms / 1000, spiralArmAngleAtR);
    if (uneven) ctx.uneven = uneven;
  }
  return ctx;
}
