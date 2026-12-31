export * from './world';
import { CELLS, madeThing as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { layoutsOf } from '../../../engine/render/things/layouts';
import type { RowLayout } from '../../../engine/render/things/rows';
import radiationWgsl from '../../../core/physics/light/planck.gen.wgsl?raw';
import ratioWgsl from '../../../core/physics/light/emission/ratio.wgsl?raw';
import noise from '../noise.wgsl?raw';
import skin from './skin.wgsl?raw';
import wgsl from './draw.wgsl?raw';
import veil from './veil.wgsl?raw';

const { row, piece } = layoutsOf(world);
const words = ({ fields }: RowLayout, names: Readonly<Record<string, string>>) =>
  Object.entries(names).map(([word, name]) => `const ${word} = ${fields.find(field => field.name === name)!.at}u;`);
const ROW_WORDS = words(row, {
  MADE_STUFF: 'a0', MADE_BAND: 'r0', MADE_DYE: 'y0', BOX_LOW: 'low', BOX_HIGH: 'high', BOX_DIRT: 'dirt', BOX_MOST: 'most',
  TURN_AT: 'pivot', TURNS: 'turns', TURN_AXIS: 'axis', TURN_REST: 'rest', TURN_WAY: 'way',
  VEIL_UP: 'veil_up', VEIL_TOP: 'veil_top', VEIL_REACH: 'veil_reach', VEIL_G: 'veil_g', VEIL_SEA: 'veil_sea',
  VEIL_SCATTER: 'veil_scatter', VEIL_LOSS: 'veil_loss', VEIL_DAY: 'veil_day', VEIL_FADE: 'veil_fade',
});
const PIECE_WORDS = words(piece, { SPOT_X: 'x', SPOT_Y: 'y', SPOT_Z: 'z', SPOT_AT: 'at', SPOT_SEED_LOW: 'seed_low', SPOT_SEED_HIGH: 'seed_high', SPOT_CELLS: 'c0' });

export const madeThing = drawnKind(world, { gloss: true, veil, wgsl: [`const MADE_EXACT = ${CELLS.length}u;`, ...ROW_WORDS, ...PIECE_WORDS, radiationWgsl, ratioWgsl, noise, skin, wgsl].join('\n') });
