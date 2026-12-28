import { gasProfile } from './gas';
import { grid, values } from './values';
import type { Table } from '../../../src/core/memory/table';
import { GasParams } from '../../../src/makers/cosmos/galaxy/physics/dust/gas/rows';
import { BodyRows, CapRows, CraftRows, PieceRows } from '../../../src/kinds/cosmos/nebula/crafted/gpu';
import { HiiRows, ShellRows, VtBandRows, VtEyeRows, VtFrameRows, VtGasBlock, VtPartRows, VtSysRows } from '../../../src/engine/render/volume/layout';
import { StudyRows } from '../../../src/engine/render/nebulae/rows';

const V = 'src';
export const blocks: readonly (readonly [file: string, ...tables: Pick<Table, 'prefix' | 'wgsl'>[]])[] = [
  ...values,
  ['src/makers/cosmos/galaxy/generator/gas/maps.wgsl', gasProfile],
  [`${V}/engine/render/volume/shaders/vt-traverse.wgsl`, grid, VtFrameRows, VtSysRows, VtPartRows, VtBandRows, VtGasBlock, GasParams, VtEyeRows, HiiRows],
  ['src/kinds/cosmos/remnant/march.wgsl', ShellRows],
  ['src/engine/render/nebulae/host.wgsl', StudyRows],
  [`${V}/kinds/cosmos/nebula/crafted/gas.wgsl`, CraftRows, PieceRows, CapRows, BodyRows],
];
