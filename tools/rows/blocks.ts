/** Which table's constants stand in which shader. write.mjs writes them there; tests/unit/shader-rows.test.ts holds them to the declarations. */
import type { Table } from '../../src/engine/table';
import { GasParams } from '../../src/photometric/physics/dust/gas-rows';
import { BodyRows, CapRows, CraftRows, PieceRows } from '../../src/photometric/volume/crafted-gpu';
import { VtFillRows } from '../../src/photometric/volume/fill-tables';
import { HiiRows, PnRows, ShellRows, VtBandRows, VtEyeRows, VtFrameRows, VtGasBlock, VtPartRows, VtSysRows } from '../../src/photometric/volume/layout';
import { GlobuleRows, KnotRows } from '../../src/photometric/volume/pn-gpu';
import { StudyRows } from '../../src/photometric/study/rows';

const V = 'src/shaders/photometric/volume';
export const blocks: readonly (readonly [file: string, ...tables: Table[]])[] = [
  [`${V}/vt-traverse.wgsl`, ...[VtFrameRows, VtSysRows, VtPartRows, VtBandRows, VtGasBlock, GasParams, VtEyeRows, HiiRows] as unknown as Table[]],
  [`${V}/vt-fill.wgsl`, VtFillRows as unknown as Table],
  [`${V}/starlight-fill.wgsl`, GasParams as unknown as Table],
  [`${V}/remnant-march.wgsl`, ShellRows as unknown as Table],
  [`${V}/pn-march.wgsl`, ...[PnRows, GlobuleRows, KnotRows] as unknown as Table[]],
  ['src/shaders/photometric/study/host.wgsl', StudyRows as unknown as Table],
  [`${V}/crafted-gas.wgsl`, ...[CraftRows, PieceRows, CapRows, BodyRows] as unknown as Table[]],
];
