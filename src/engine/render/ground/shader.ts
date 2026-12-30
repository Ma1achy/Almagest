import { withoutBlocks } from '../gpu/wgsl-modules';
import type { GroundStage } from './stages';
import { CELLS, STORE } from '../../../core/math/geometry/cube';
import noise from '../../../makers/land/terrain/rock-look/solid/noise.wgsl?raw';
import helpers from '../../../makers/land/terrain/rock-look/solid/blocks-helpers.wgsl?raw';
import blocks from '../../../makers/land/terrain/rock-look/solid/blocks-field.wgsl?raw';
import columns from '../../../makers/land/terrain/rock-look/solid/columns.wgsl?raw';
import crag from '../../../makers/land/terrain/rock-look/solid/crag-field.wgsl?raw';
import boulders from '../../../makers/land/terrain/rock-look/solid/boulders.wgsl?raw';
import solid from '../../../makers/land/terrain/rock-look/solid/field.wgsl?raw';
import { BLOCK_CELLS, BLOCK_SIDE, BLOCKS_PER_PAGE, TEXELS_PER_PAGE } from './bounds';
import cone from './cone.wgsl?raw';
import stones from './stones.wgsl?raw';
import trace from './trace.wgsl?raw';
import contact from './contact.wgsl?raw';

// source: per-ray work budget for the surface pass, including six bisections of a four-pixel bracket.
export const GROUND_STEPS = 32, GROUND_SOLID_STEPS = 640, GROUND_REFINE = 6, GROUND_SHADOW = 12;
const sizes = `
const GROUND_STEPS = ${GROUND_STEPS}u;
const GROUND_SOLID_STEPS = ${GROUND_SOLID_STEPS}u;
const GROUND_REFINE = ${GROUND_REFINE}u;
const GROUND_SHADOW = ${GROUND_SHADOW}u;
const RELIEF_BLOCKS = ${BLOCKS_PER_PAGE}u;
const RELIEF_NODES = ${TEXELS_PER_PAGE}u;
const RELIEF_BLOCK = ${BLOCK_CELLS}.0;
const RELIEF_SIDE = ${BLOCK_SIDE}u;
const RELIEF_CELLS = ${CELLS}.0;
const RELIEF_STORE = ${STORE}u;
`;

const fields = { columns: 'rock_columns_field_eval', crags: 'rock_crag_field_eval', blocks: 'rock_blocks_field_eval' };

export function groundTrace(stage?: GroundStage) {
  let gap = stones, start = contact;
  if (stage) {
    const soil = stage === 'relief' || stage === 'stones';
    gap = soil ? withoutBlocks(gap, 'cliff')
      : withoutBlocks(gap, 'grain').replace('rock_solid_field_eval', fields[stage]);
    if (stage !== 'stones') {
      gap = withoutBlocks(gap, 'stones');
      start = withoutBlocks(start, 'stones');
    }
    start = start.replace('// #place role', 'if (field.cliff == ' + soil + ') { return flat; }');
  }
  return [sizes, noise, helpers, blocks, columns, crag, boulders, solid, cone, gap, trace, start].join('\n');
}
