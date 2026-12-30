import { PC_PER_KPC } from '../../../../../core/physics/frames/coordinates';
import { solarLayer } from '../../physics/dust/density';
import { KAPPA_D } from '../../physics/gas/light/metallicity';
import type { GalaxyStructureContext } from '../galaxy-field';
import type { SplatBufferWriter } from '../writer';

export { columnArea } from '../../physics/dust-budget';

export function dustColumn(ctx: GalaxyStructureContext): number {
  const gas = ctx.gas;
  if (!gas) return 0;
  if ((ctx.params.localBubble ?? 0) > 0) gas.solarLayer = solarLayer(gas);
  return KAPPA_D * gas.tables.dustMass / (PC_PER_KPC * gas.kpcPerUnit) ** 2;
}

export function emitFractalDustSubsystem(_points: SplatBufferWriter, ctx: GalaxyStructureContext,
  _count: number, _absorbedBolLum1e6Lsun: number, _exact?: boolean, _column?: boolean): number {
  return dustColumn(ctx);
}
