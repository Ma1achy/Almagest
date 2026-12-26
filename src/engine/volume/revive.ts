import { AnalyticDiscGas } from '../../makers/galaxy/physics/gas/gas-field';
import { GasProfiles } from '../../makers/galaxy/physics/gas/profiles';
import { GalaxyPotential } from '../../makers/galaxy/physics/potential';
import { galaxyInput, USE_GAS_FIELD } from '../../makers/galaxy/physics/galaxy-model';
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';

export function reviveGas(ctx: GalaxyStructureContext): GalaxyStructureContext {
  if (!ctx.gas || (ctx.gas as unknown) instanceof AnalyticDiscGas) return ctx;
  const profiles = Object.assign(Object.create(GasProfiles.prototype) as GasProfiles, ctx.gas.tables.profiles);
  const gas = Object.assign(Object.create(AnalyticDiscGas.prototype) as AnalyticDiscGas, ctx.gas,
    { tables: { ...ctx.gas.tables, profiles } });
  let model: GalaxyPotential | undefined;
  Object.defineProperties(gas, {
    catalogue: { writable: true },
    frame: { value: { ...ctx, gas: null } },
    model: { get: () => model ??= new GalaxyPotential(galaxyInput(ctx.params, USE_GAS_FIELD)) },
  });
  return { ...ctx, gas };
}
