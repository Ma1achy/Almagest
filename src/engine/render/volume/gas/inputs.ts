import { gasInputs } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/inputs';
import { GAS_MAP_R, hydrogenPerDust } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { vtMidplaneRows } from '../light/midplane';
import type { GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';

export type GasLayerInputs = ReturnType<typeof gasLayerInputs>;
export function gasLayerInputs(ctx: GalaxyStructureContext, n = GAS_MAP_R, gas = ctx.gas!) {
  const prep = gasInputs(gas, ctx, n);
  return { prep, midplane: vtMidplaneRows(gas, ctx, prep.rows, n), hydrogen: hydrogenPerDust(gas, prep.rMin, prep.lnSpan) };
}
