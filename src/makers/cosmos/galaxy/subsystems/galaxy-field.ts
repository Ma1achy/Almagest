import { AnalyticDiscGas } from '../physics/gas/field';
import { unevenParams, unevenTable } from '../physics/gas/flow/uneven';
import { verticalAt } from '../physics/gas/flow/vertical';
import type { ProceduralGalaxyParams } from '../types';
import { spiralArmAngleAtR, type GalaxyStructureContext } from './disc-pattern';
import { discPattern, discPotential } from './disc/pattern';

export * from './disc-pattern';
export * from './disc/warp';
export * from './disc/stellar-response';

export function buildGalaxyStructureContext(given: ProceduralGalaxyParams, includeGas = true, patternOnly = false): GalaxyStructureContext {
  const { ctx, model } = discPattern(given, patternOnly);
  if (includeGas && !patternOnly && model.profiles) {
    ctx.superbubbles = [];
    ctx.gas = new AnalyticDiscGas(model, model.profiles, ctx);
    const uneven = unevenTable(ctx, kpc => verticalAt(ctx.gas!.tables.vertical, kpc).H2.rms / 1000, spiralArmAngleAtR);
    if (uneven) ctx.uneven = uneven;
  }
  return ctx;
}

export function restoreStructure(saved: GalaxyStructureContext, given: ProceduralGalaxyParams): GalaxyStructureContext {
  const params = unevenParams(given);
  const model = discPotential(params);
  const ctx: GalaxyStructureContext = { ...saved, params, potential: saved.potential ? model : null, gas: null };
  if (saved.gas && model.profiles) ctx.gas = new AnalyticDiscGas(model, model.profiles, ctx, saved.gas.tables);
  return ctx;
}
