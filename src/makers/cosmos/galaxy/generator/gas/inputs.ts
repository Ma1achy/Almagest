import type { AnalyticDiscGas } from '../../physics/gas/field';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { gasInputs } from '../../physics/dust/gas/grid/inputs';

export function acceptedInputs(gas: AnalyticDiscGas, ctx: GalaxyStructureContext, n: number) {
  return gasInputs(gas, ctx, n, true);
}
