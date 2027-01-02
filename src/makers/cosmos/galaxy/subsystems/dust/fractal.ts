import * as det from '../../../../../core/math/det';
import { PC_PER_KPC } from '../../../../../core/physics/frames/coordinates';
import { solarLayer } from '../../physics/dust/density';
import { KAPPA_D } from '../../physics/gas/light/metallicity';
import type { GalaxyStructureContext } from '../galaxy-field';

export { columnArea } from '../../physics/dust-budget';

export function dustColumn(ctx: GalaxyStructureContext): number {
  const gas = ctx.gas;
  if (!gas) return 0;
  if ((ctx.params.localBubble ?? 0) > 0) gas.solarLayer = solarLayer(gas);
  return KAPPA_D * gas.tables.dustMass / det.whole((PC_PER_KPC * gas.kpcPerUnit), 2);
}

