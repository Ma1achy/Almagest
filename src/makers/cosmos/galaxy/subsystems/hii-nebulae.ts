import type { showcaseGas } from '../generator/gas/hii-nebulae';
import type { GalaxyStructureContext } from './galaxy-field';
import type { ObRootDonor } from './stars/star-clusters';
import type { SplatBufferWriter } from './writer';
import { emitIonisedGas } from './ionised';

export function emitHiiNebulaeSubsystem(
  _points: SplatBufferWriter | undefined,
  ctx: GalaxyStructureContext,
  nMaxPool: number,
  totalNebLum1e6LsunR: number,
  sfActivity = 1.0,
  exactBudgetMode = false,
  donors?: readonly ObRootDonor[],
  showcase?: typeof showcaseGas,
): void {
  if (nMaxPool <= 0 || totalNebLum1e6LsunR <= 1e-9) return;
  const p = ctx.params;
  if (p.subjectMode === 'star' || p.subjectMode === 'artefact') return;

  if (ctx.gas) return emitIonisedGas(ctx, nMaxPool, totalNebLum1e6LsunR, sfActivity, exactBudgetMode, donors, showcase);
}
