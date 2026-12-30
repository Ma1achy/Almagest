import { radialGrid } from '../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { optics } from '../../../src/engine/simulate/matter/light/front';
import { measuredClouds } from './gas';
import { MARGIN, SIDE } from '../../../src/kinds/cosmos/primordial/view-blocks';
import { atlasLayout } from '../../../src/makers/cosmos/galaxy/physics/planetary/texels';
import { sandLayout } from '../../../src/kinds/life/microscopic/sand';
import { POLES, starLayout } from '../../../src/kinds/cosmos/star/flares';
import { skyLayout } from '../../../src/kinds/land/weather/march/sky';
import { gasStructure } from '../../../src/makers/cosmos/galaxy/physics/gas/flow/disc-structure';
import { shielding } from '../../../src/makers/cosmos/galaxy/physics/gas/field';
import { armProfile } from '../../../src/makers/cosmos/galaxy/subsystems/near/starfield';
import { VT_FLAT_STORED_Z, VT_STORED, latticeLayout } from '../../../src/universe/web/lattice';
import { numbers } from './numbers';

const { VT_INTERIOR, VT_LEVEL_BIAS, VT_ANCHOR_LEVEL } = latticeLayout;
export const grid = numbers('VT_GRID', { f32: { VT_INTERIOR }, u32: { VT_STORED, VT_FLAT_STORED_Z }, i32: { VT_LEVEL_BIAS, VT_ANCHOR_LEVEL } });
export const values = [
  ['src/engine/render/matter/light/pass.wgsl', numbers('OPTICS', { float: optics })],
  ['src/engine/render/volume/shaders/stellar-field.wgsl', numbers('ARMS', { f32: armProfile })],
  ['src/kinds/cosmos/primordial/web/pass.wgsl', numbers('BLOCK', { integer: { SIDE, MARGIN } })],
  ['src/kinds/cosmos/nebula/planetary/march.wgsl', numbers('PN_ATLAS', { f32: { PN_UNIT: atlasLayout.PN_UNIT }, float: radialGrid })],
  ['src/kinds/life/microscopic/ground/sand.wgsl', numbers('GRAIN', { integer: { PLANES: sandLayout.PLANES } })],
  ['src/kinds/cosmos/star/shaders/star.wgsl', numbers('FLARES', { u32: { STARS: starLayout.STARS, STAR_SPOTS: POLES, STAR_FLARES: starLayout.FLARES, STAR_HEATS: starLayout.HEATS } })],
  ['src/kinds/land/weather/march/field.wgsl', numbers('SHEET', { u32: { PAGES: skyLayout.SHEETS, WORDS: skyLayout.WORDS } })],
  ['src/makers/cosmos/galaxy/physics/dust/gas/grid/maps.wgsl', numbers('DISC', { float: { ...gasStructure, ...measuredClouds, SHIELD_INDEX: shielding.SHIELD_INDEX }, u32: { SHIELD_STEPS: shielding.SHIELD_STEPS } })],
] as const;
