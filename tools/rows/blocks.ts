/** Which table's constants stand in which shader. write.mjs writes them there; tests/unit/shader-rows.test.ts holds them to the declarations. */
import type { Table } from '../../src/engine/table';
import { HiiRows } from '../../src/photometric/volume/layout';

const V = 'src/shaders/photometric/volume';
export const blocks: readonly (readonly [file: string, ...tables: Table[]])[] = [
  [`${V}/vt-traverse.wgsl`, HiiRows as unknown as Table],
];
