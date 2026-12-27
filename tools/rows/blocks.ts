/** Which table's constants stand in which shader. write.mjs writes them there; tests/unit/engine/memory/shader-rows.test.ts holds them to the declarations. */
import type { Table } from '../../src/engine/memory/table';
import { GasParams } from '../../src/makers/galaxy/physics/dust/gas/rows';
import { BodyRows, CapRows, CraftRows, PieceRows } from '../../src/kinds/nebula/crafted/gpu';
import { HiiRows, ShellRows, VtBandRows, VtEyeRows, VtFrameRows, VtGasBlock, VtPartRows, VtSysRows } from '../../src/engine/volume/layout';
import { StudyRows } from '../../src/engine/study/rows';

const V = 'src';
export const blocks: readonly (readonly [file: string, ...tables: Table[]])[] = [
  [`${V}/engine/volume/shaders/vt-traverse.wgsl`, ...[VtFrameRows, VtSysRows, VtPartRows, VtBandRows, VtGasBlock, GasParams, VtEyeRows, HiiRows] as unknown as Table[]],
  ['src/kinds/remnant/march.wgsl', ShellRows as unknown as Table],
  ['src/engine/study/host.wgsl', StudyRows as unknown as Table],
  [`${V}/kinds/nebula/crafted/gas.wgsl`, ...[CraftRows, PieceRows, CapRows, BodyRows] as unknown as Table[]],
];
