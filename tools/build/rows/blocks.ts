import { gasProfile } from './gas';
import { numbers } from './numbers';
import { grid, values } from './values';
import type { Table } from '../../../src/core/memory/table';
import { GasParams } from '../../../src/makers/cosmos/galaxy/physics/dust/gas/rows';
import { BodyRows, CapRows, CraftRows, PieceRows } from '../../../src/engine/render/volume/nebulae/crafted';
import { HiiRows, ShellRows, VtBandRows, VtEyeRows, VtFrameRows, VtGasBlock, VtPartRows, VtSysRows } from '../../../src/engine/render/volume/layout';
import { StudyRows } from '../../../src/engine/render/nebulae/rows';
import { GalaxyColour, GalaxyHead } from '../../../src/engine/render/volume/galaxies/layout';
import { CloudHead, NebulaRow } from '../../../src/engine/render/volume/nebulae/layout';
import { TreeChip, treeWalk } from '../../../src/engine/render/volume/tree/chip';

const V = 'src';
export const blocks: readonly (readonly [file: string, ...tables: Pick<Table, 'prefix' | 'wgsl'>[]])[] = [
  ...values,
  ['src/makers/cosmos/galaxy/generator/gas/maps.wgsl', gasProfile],
  [`${V}/engine/render/volume/shaders/vt-traverse.wgsl`, grid, VtFrameRows, VtSysRows, VtPartRows, VtBandRows, VtGasBlock, GasParams, VtEyeRows, HiiRows],
  ['src/kinds/cosmos/remnant/march.wgsl', ShellRows],
  ['src/engine/render/nebulae/host.wgsl', StudyRows],
  ['src/engine/render/volume/galaxies/shaders/record.wgsl', GalaxyHead, GalaxyColour],
  ['src/engine/render/volume/nebulae/shaders/store.wgsl', CloudHead, NebulaRow],
  ['src/engine/render/volume/tree/walk.wgsl', TreeChip, numbers('TREE_WALK', { u32: treeWalk })],
  ['src/engine/render/volume/nebulae/shaders/crafted-gas.wgsl', CraftRows, PieceRows, CapRows, BodyRows],
];
