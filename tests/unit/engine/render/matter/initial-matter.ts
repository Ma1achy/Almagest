import { strict as assert } from 'node:assert';
import ts from 'typescript';
import source from '../../../../../src/engine/render/matter/base.wgsl?raw';
import type { Matter, MaterialRow, Vector3 } from '../../../../../src/core/physics/matter/types';
import { camel } from '../../../../../tools/build/twin.mjs';
import { matterRecord } from '../../../../../tools/build/twin-matter.mjs';

const reference = matterRecord(source, ['matter_of'], camel);
const { outputText } = ts.transpileModule(reference, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});
const referenceModule: { matterOf?: (row: MaterialRow, normal: Vector3) => Matter } = {};
new Function('exports', outputText)(referenceModule);
assert.ok(referenceModule.matterOf, 'The shader did not produce the matter_of reference.');
export const matterOf = referenceModule.matterOf;
