import { lightByAge } from '../../physics/stellar/ages';
import { type GalaxyStructureContext } from '../../subsystems/galaxy-field';

export function withLight(ctx: GalaxyStructureContext): GalaxyStructureContext {
  ctx.lightAges ??= lightByAge(ctx);
  return ctx;
}
