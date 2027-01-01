import { withoutBlocks } from '../gpu/wgsl-modules';
import type { GroundStage } from './stages';
import { STILL_TEXEL_PX, WHOLE_AT } from '../../run/level/texels';
import { CELLS, STORE } from '../../../core/math/geometry/cube';
import noise from '../../../makers/land/terrain/rock-look/solid/noise.wgsl?raw';
import helpers from '../../../makers/land/terrain/rock-look/solid/blocks/placement.wgsl?raw';
import blocks from '../../../makers/land/terrain/rock-look/solid/blocks/shape.wgsl?raw';
import columns from '../../../makers/land/terrain/rock-look/solid/columns.wgsl?raw';
import crag from '../../../makers/land/terrain/rock-look/solid/crag.wgsl?raw';
import kept from '../../../makers/land/terrain/rock-look/solid/kept.wgsl?raw';
import boulders from '../../../makers/land/terrain/rock-look/solid/boulders.wgsl?raw';
import solid from '../../../makers/land/terrain/rock-look/solid.wgsl?raw';
import { BLOCK_CELLS, BLOCK_SIDE, BLOCKS_PER_PAGE, TEXELS_PER_PAGE } from './bounds';
import { FIELD_SIDE, HEAT_K, HEAT_WORDS, TONE_LOG2 } from './relief';
import cone from './cone.wgsl?raw';
import reliefPage from './relief-page.wgsl?raw';
import page from './page.wgsl?raw';
import unraised from './unraised.wgsl?raw';
import cover from './cover.wgsl?raw';
import stones from './stones.wgsl?raw';
import trace from './trace.wgsl?raw';
import contact from './contact.wgsl?raw';

// source: per-ray work budget for the surface pass, including six bisections of a four-pixel bracket.
export const GROUND_STEPS = 32, GROUND_SOLID_STEPS = 640, GROUND_REFINE = 6, GROUND_SHADOW = 12;
// source: a ray crosses at most 128 of the cells of a page and 16 of its blocks
const PAGE_STEPS = 2 * CELLS + 2 * BLOCK_SIDE;
// source: ESTIMATE, pages a ray to the sun is followed over; those beyond the picture are coarser and so wider
const SHADOW_PAGES = 24;
const sizes = `
const GROUND_STEPS = ${GROUND_STEPS}u;
const GROUND_SOLID_STEPS = ${GROUND_SOLID_STEPS}u;
const GROUND_REFINE = ${GROUND_REFINE}u;
const GROUND_SHADOW = ${GROUND_SHADOW}u;
const PAGE_STEPS = ${PAGE_STEPS}u;
const SHADOW_PAGES = ${SHADOW_PAGES}u;
const TEXEL_PX = ${STILL_TEXEL_PX.toFixed(1)};
const WHOLE_AT = ${WHOLE_AT};
const RELIEF_BLOCKS = ${BLOCKS_PER_PAGE}u;
const RELIEF_NODES = ${TEXELS_PER_PAGE}u;
const RELIEF_FIELDS = ${FIELD_SIDE ** 2}u;
const FIELD_SIDE = ${FIELD_SIDE}u;
const RELIEF_HEAT = ${HEAT_WORDS}u;
const TONE_LOW = ${TONE_LOG2[0]}.0;
const TONE_HIGH = ${TONE_LOG2[1]}.0;
const HEAT_LOW = ${1 / HEAT_K[0]};
const HEAT_HIGH = ${1 / HEAT_K[1]};
const RELIEF_BLOCK = ${BLOCK_CELLS}.0;
const RELIEF_SIDE = ${BLOCK_SIDE}u;
const RELIEF_CELLS = ${CELLS}.0;
const RELIEF_STORE = ${STORE}u;
`;

const fields = { columns: 'rock_columns_eval', crags: 'rock_crag_eval', blocks: 'rock_blocks_eval' };

export const reliefCover = () => [sizes, reliefPage, cover].join('\n');
// source: OURS, a drawn page stands as a shell around its ground, so a ray begins where it comes in; a bare facet lies inside, and its ray goes back first
export const pageEntry = (raised: boolean) => page.replace('  // #place unraised\n', raised ? '' : unraised);
export const pageMoves = page.slice(page.indexOf('fn pageHeightM('), page.indexOf('\n}\n', page.indexOf('fn pageHeightM(')) + 3) + page.slice(page.indexOf('fn uprightAt'), page.indexOf('fn enterPage'));
export const nodeCover = 'struct Soils { low: vec4f, high: vec4f }\nfn pageSoils(p: SurfaceVertex) -> Soils { return Soils(p.low, p.high); }\nfn pageTone(p: SurfaceVertex) -> f32 { return 1.0; }\nfn pagePainted(page: u32) -> bool { return false; }';

export function groundTrace(stage?: Exclude<GroundStage, 'flat' | 'distant'>) {
  let gap = stones, start = contact, walk = trace;
  if (stage) {
    const soil = stage === 'relief' || stage === 'stones';
    if (soil) walk = withoutBlocks(walk, 'cliff', 'shade');
    gap = soil ? withoutBlocks(gap, 'cliff')
      : withoutBlocks(gap, 'grain').replace('rock_solid_eval', fields[stage]);
    if (stage !== 'stones') {
      gap = withoutBlocks(gap, 'stones');
      start = withoutBlocks(start, 'stones');
    }
    start = start.replace('// #place role', 'if (field.cliff == ' + soil + ') { return flat; }');
  }
  return [withoutBlocks(noise, 'corners'), withoutBlocks(helpers, 'blocks'), kept, blocks, columns, crag, boulders, solid, pageEntry(!!stage), cone, gap, walk, start].join('\n');
}
