export * from './world';
import { madeThing as world } from './world';
import { drawnKind } from '../../engine/kind';
import { RowLayout } from '../../engine/rows';
import skin from '../../makers/made/skin.wgsl?raw';
import { PIECE_ROW, ROW } from '../../makers/made/things';
import wgsl from './made.wgsl?raw';
import veil from './veil.wgsl?raw';

const row = new RowLayout(ROW), piece = new RowLayout(PIECE_ROW, 1), of = (r: RowLayout<any>, name: string) => `${r.fields.find(f => f.name === name)!.at}u`;
const WORDS = { MADE_STUFF: of(row, 'a0'), MADE_BAND: of(row, 'r0'), MADE_DYE: of(row, 'y0'), BOX_LOW: of(row, 'low'), BOX_HIGH: of(row, 'high'), BOX_DIRT: of(row, 'dirt'), BOX_MOST: of(row, 'most'), TURN_AT: of(row, 'pivot'), TURNS: of(row, 'turns'), TURN_AXIS: of(row, 'axis'), TURN_REST: of(row, 'rest'), TURN_WAY: of(row, 'way'), VEIL_UP: of(row, 'veil_up'), VEIL_TOP: of(row, 'veil_top'), VEIL_REACH: of(row, 'veil_reach'), VEIL_G: of(row, 'veil_g'), VEIL_SEA: of(row, 'veil_sea'), VEIL_SCATTER: of(row, 'veil_scatter'), VEIL_LOSS: of(row, 'veil_loss'), VEIL_DAY: of(row, 'veil_day'), VEIL_FADE: of(row, 'veil_fade'),
  SPOT_X: of(piece, 'x'), SPOT_Y: of(piece, 'y'), SPOT_Z: of(piece, 'z'), SPOT_AT: of(piece, 'at'), SPOT_SEED_LOW: of(piece, 'seed_low'), SPOT_SEED_HIGH: of(piece, 'seed_high'), SPOT_CELLS: of(piece, 'c0') };

export const madeThing = drawnKind(world, { gloss: true, wgsl: `${Object.entries(WORDS).map(([k, v]) => `const ${k} = ${v};`).join('\n')}\n${skin}\n${wgsl}`, veil });
