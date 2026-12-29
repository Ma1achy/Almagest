/** The sampler's text: the parts that vt-sample.wgsl lists, joined in its order. What they build on (vt-traverse, vt-neb, dust-ir, dust-field) is left to who asks. */
import list from '../../shaders/photometric/volume/vt-sample.wgsl?raw';
import types from '../../shaders/photometric/volume/sample/types.wgsl?raw';
import system from '../../shaders/photometric/volume/sample/system.wgsl?raw';
import gas from '../../shaders/photometric/volume/sample/gas.wgsl?raw';
import bricks from '../../shaders/photometric/volume/sample/bricks.wgsl?raw';
import halo from '../../shaders/photometric/volume/sample/halo.wgsl?raw';
import cursor from '../../shaders/photometric/volume/sample/cursor.wgsl?raw';
import near from '../../shaders/photometric/volume/sample/near.wgsl?raw';
import glow from '../../shaders/photometric/volume/sample/glow.wgsl?raw';
import dense from '../../shaders/photometric/volume/sample/dense.wgsl?raw';
import sample from '../../shaders/photometric/volume/sample/sample.wgsl?raw';
import columns from '../../shaders/photometric/volume/sample/columns.wgsl?raw';
import bounds from '../../shaders/photometric/volume/sample/bounds.wgsl?raw';

const PARTS: Readonly<Record<string, string>> = { types, system, gas, bricks, halo, cursor, near, glow, dense, sample, columns, bounds };
export const SAMPLE_WGSL = [...list.matchAll(/^\/\/ #import \.\/sample\/(\w+)\.wgsl$/gm)].map(m => {
  const part = PARTS[m[1]!];
  if (part === undefined) throw new Error(`vt-sample.wgsl lists a part that sample-wgsl.ts does not have: ${m[1]}`);
  return part;
}).join('\n');
