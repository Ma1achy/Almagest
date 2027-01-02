import { GAS_MAP_PHI, GAS_MAP_R, prepareGasMaps } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { VT_IDENTITY } from '../../../../makers/cosmos/galaxy/scene/placement';
import { vtMidplaneRows } from './midplane';
import type { VtGalaxy } from '../scene/index';

export interface GasStructure {
  readonly structureCtx: VtGalaxy['ctx'];
  readonly galaxies?: readonly VtGalaxy[];
  readonly carried?: { readonly field: VtGalaxy['carried'] };
}

export function gassy(data: GasStructure) {
  const all: readonly VtGalaxy[] = data.galaxies ?? [{ ctx: data.structureCtx, place: VT_IDENTITY, carried: data.carried?.field }];
  return all.filter(g => g.ctx.gas);
}

export interface GasDisc { middle: Float32Array; params: ReturnType<typeof prepareGasMaps>['params']; rMin: number; lnSpan: number }
export const gasDiscsOf = (data: GasStructure): GasDisc[] => gassy(data).map(({ ctx }) => {
  const { rows, params, rMin, lnSpan } = prepareGasMaps(ctx.gas!, ctx, GAS_MAP_R, GAS_MAP_PHI, true);
  return { middle: vtMidplaneRows(ctx.gas!, ctx, rows, GAS_MAP_PHI), params, rMin, lnSpan };
});
