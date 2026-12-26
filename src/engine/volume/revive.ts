import { AnalyticDiscGas } from '../../makers/galaxy/physics/gas/gas-field';
import { GalaxyPotential } from '../../makers/galaxy/physics/potential';
import { galaxyInput, USE_GAS_FIELD } from '../../makers/galaxy/physics/galaxy-model';
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';

/**
 * A context from the catalogue worker is a structured clone: its gas is
 * plain data without the potential, the profiles' methods or the
 * back-reference the map builders use. Rebuild the gas from the same
 * params, then take every data field the generator set on the clone
 * (solarLayer, referenceDensity, ionised, the tables' vertical solution);
 * only the profiles stay live. A live context is returned as is.
 */
export function reviveGas(ctx: GalaxyStructureContext): GalaxyStructureContext {
  if (!ctx.gas || (ctx.gas as unknown) instanceof AnalyticDiscGas) return ctx;
  const old = ctx.gas;
  const model = new GalaxyPotential(galaxyInput(ctx.params, USE_GAS_FIELD));
  const out = { ...ctx };
  const gas = new AnalyticDiscGas(model, model.profiles!, out);
  for (const [key, v] of Object.entries(old)) if (key !== 'tables') (gas as unknown as Record<string, unknown>)[key] = v;
  const tables = gas.tables as unknown as Record<string, unknown>;
  for (const [key, v] of Object.entries(old.tables)) if (key !== 'profiles') tables[key] = v;
  out.gas = gas;
  return out;
}
