/** The galaxy's own shear of the dust field, as the shader reads it: dust_shear (vt-sample.wgsl) from the rows of fill-tables.ts. */
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { type ShearFn } from './field';

export function sceneShear(ctx: GalaxyStructureContext): ShearFn | undefined {
  const table = ctx.gas?.tables?.shear;
  if (!table) return undefined;
  const reach = table.maxR / ctx.gas!.kpcPerUnit, turn = table.turn;
  return r => {
    const u = Math.min(15, Math.max(0, 15 * Math.sqrt(r / Math.max(reach, 1e-6)))), i = Math.min(Math.floor(u), 14), a = turn[i]!, b = turn[i + 1]!;
    return [ctx.winding * (a + (b - a) * (u - i)), 0.5 * u * Math.abs(b - a)];
  };
}
