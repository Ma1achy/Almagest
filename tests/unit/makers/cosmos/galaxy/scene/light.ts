import type { GeneratedSplatBuffers } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { galaxyLightPlan } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';

export function galaxyLight(made: GeneratedSplatBuffers) {
  const parts = made.galaxies?.map(galaxy => galaxy.ctx) ?? [made.structureCtx];
  const diffuse = parts.reduce((sum, ctx) => sum + galaxyLightPlan(ctx).totalStellarLum1e6LsunR, 0);
  const clusters = (made.structureCtx.clusters ?? []).reduce((sum, c) => sum + c.lum1e6LsunR, 0);
  const resolved = made.resolvedStarLum1e6LsunR;
  const mapped = made.mappedStarLum1e6LsunR;
  const lines = made.mappedLineLum1e6LsunR;
  return { diffuse, clusters, resolved, mapped, lines, all: diffuse + clusters + resolved + mapped + lines };
}
