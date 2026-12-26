/** The sampler's text: the parts that vt-sample.wgsl lists, joined in its order. What they build on (vt-traverse, vt-neb, dust-ir, dust-field) is left to who asks. */
import list from './shaders/vt-sample.wgsl?raw';
import types from './shaders/sample/types.wgsl?raw';
import system from './shaders/sample/system.wgsl?raw';
import gas from './shaders/sample/gas.wgsl?raw';
import bricks from './shaders/sample/bricks.wgsl?raw';
import halo from './shaders/sample/halo.wgsl?raw';
import cursor from './shaders/sample/cursor.wgsl?raw';
import screens from './shaders/sample/screens.wgsl?raw';
import glow from './shaders/sample/glow.wgsl?raw';
import dense from './shaders/sample/dense.wgsl?raw';
import sample from './shaders/sample/sample.wgsl?raw';
import columns from './shaders/sample/columns.wgsl?raw';
import bounds from './shaders/sample/bounds.wgsl?raw';

const PARTS: Readonly<Record<string, string>> = { types, system, gas, bricks, halo, cursor, screens, glow, dense, sample, columns, bounds };
export const SAMPLE_WGSL = [...list.matchAll(/^\/\/ #import \.\/sample\/(\w+)\.wgsl$/gm)].map(m => {
  const part = PARTS[m[1]!];
  if (part === undefined) throw new Error(`vt-sample.wgsl lists a part that sample-wgsl.ts does not have: ${m[1]}`);
  return part;
}).join('\n');
