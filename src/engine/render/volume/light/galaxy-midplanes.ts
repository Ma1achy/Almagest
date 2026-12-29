import { GAS_MAP_PHI, GAS_MAP_R, prepareGasMaps } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import type { GeneratedSplatBuffers } from '../../../../makers/cosmos/galaxy/presets/procedural/index';
import { VT_IDENTITY } from '../../../../makers/cosmos/galaxy/scene/placement';
import { vtMidplaneRows } from './midplane';
import { MAX_SYSTEMS, type VtGalaxy } from '../scene/index';

export function gassy(data: GeneratedSplatBuffers) {
  const all: VtGalaxy[] = data.galaxies ?? [{ ctx: data.structureCtx, place: VT_IDENTITY, carried: data.carried?.field }];
  return all.filter(g => g.ctx.gas).slice(0, MAX_SYSTEMS);
}

export interface GasDisc { middle: Float32Array; params: ReturnType<typeof prepareGasMaps>['params']; rMin: number; lnSpan: number }
export const gasDiscsOf = (data: GeneratedSplatBuffers): GasDisc[] => gassy(data).map(({ ctx }) => {
  const { rows, params, rMin, lnSpan } = prepareGasMaps(ctx.gas!, ctx, GAS_MAP_R, GAS_MAP_PHI, true);
  return { middle: vtMidplaneRows(ctx.gas!, ctx, rows, GAS_MAP_PHI), params, rMin, lnSpan };
});
