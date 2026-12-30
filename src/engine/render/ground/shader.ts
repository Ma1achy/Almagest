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
export const groundTrace = [sizes, noise, helpers, blocks, columns, crag, boulders, solid, cone, stones, trace, contact].join('\n');
