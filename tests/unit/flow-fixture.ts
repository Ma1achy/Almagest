// The library piece the flow tests read: a young star's jet.
import fs from 'node:fs';
import { readFlow } from '../../src/engine/volume/flow';
import type { FlowSpec } from '../../src/makers/galaxy/flow-spec';

const file = fs.readFileSync(new URL('../../src/makers/galaxy/physics/data/flow-young-star.flow', import.meta.url));
export const flowBytes = file.length;
export const loadPiece = (drop = 0) => readFlow(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer, drop);
export const spec: FlowSpec = { piece: 'young-star', centre: [2.2, -3.1, 0.04], seed: 7, lengthPc: 0.4, lumLsun: 0.05 };
