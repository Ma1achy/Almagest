import type { catalogueStars } from '../../generator/diffuse-stellar';
import { stellarLight } from '../../scene/stellar/populations';
import { type GalaxyStructureContext } from '../galaxy-field';
import type { SplatBufferWriter } from '../writer';
import { emitSpheroids } from './diffuse/spheroid';
import { emitBar } from './diffuse/bar';
import { emitRings } from './diffuse/rings';
import { emitDisc } from './diffuse/disc';
import { emitCollisionRing } from './diffuse/collision-ring';
import { emitPolarRing } from './diffuse/polar-ring';
import { emitJet } from './diffuse/jet';
import { emitShells } from './diffuse/shells';
import { emitStreams, emitTail } from './diffuse/streams';
import { emitDwarfs, emitMerger } from './diffuse/companions';
import { stellarPlan } from './diffuse/allocation';

export function emitDiffuseStellarSubsystem(
  writer: SplatBufferWriter,
  ctx: GalaxyStructureContext,
  nBudget: number,
  totalStellarLum1e6LsunR: number,
  exactBudgetMode: boolean,
  light: ReturnType<typeof stellarLight> | ReturnType<typeof import('../../generator/catalogue').stellarLight>,
  catalogue?: typeof catalogueStars,
): ((index: number) => boolean) | undefined {
  if (nBudget <= 0 || totalStellarLum1e6LsunR <= 1e-10) return;
  const p = ctx.params;
  if (p.subjectMode === 'star' || p.subjectMode === 'artefact') return;

  const plan = stellarPlan(writer, ctx, nBudget, totalStellarLum1e6LsunR, exactBudgetMode, light, catalogue);
  emitSpheroids(plan);
  plan.discMass = emitBar(plan);
  plan.discMass = emitRings(plan);
  const fieldSlot = emitDisc(plan);
  emitCollisionRing(plan);
  emitPolarRing(plan);
  emitJet(plan);
  emitShells(plan);
  emitStreams(plan);
  emitTail(plan);
  emitDwarfs(plan);
  emitMerger(plan);
  return fieldSlot;
}
