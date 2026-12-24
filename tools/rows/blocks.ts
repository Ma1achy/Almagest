/** Which table's constants stand in which shader. write.mjs writes them there; tests/unit/shader-rows.test.ts holds them to the declarations. */
import type { Table } from '../../src/engine/table';
import { GasParams } from '../../src/photometric/physics/dust/gas-rows';
import { HiiRows, VtBandRows, VtEyeRows, VtFrameRows, VtGasBlock, VtPartRows, VtSysRows } from '../../src/photometric/volume/layout';

const V = 'src/shaders/photometric/volume';
export const blocks: readonly (readonly [file: string, ...tables: Table[]])[] = [
  [`${V}/vt-traverse.wgsl`, ...[VtFrameRows, VtSysRows, VtPartRows, VtBandRows, VtGasBlock, GasParams, VtEyeRows, HiiRows] as unknown as Table[]],
  [`${V}/starlight-fill.wgsl`, GasParams as unknown as Table],
];
