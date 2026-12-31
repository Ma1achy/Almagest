import type { Vector3 } from '../../../../core/math/vec';
import type { VolumeBlock } from '../../../../engine/render/picture/volume-store';
import type { RingBook } from '../book';

// source: ./sheet.wgsl and engine/render/volume/rings/cast.wgsl, the rows of one sheet
export const RUNGS_HELD = 8;
const RUNG_ROWS = 7, NEAR = 13, LAMPS = 20;
export const LAMPS_HELD = 2;
const ROWS = LAMPS + 2 * LAMPS_HELD;
export const SHEET_CONSTANTS = [`const RING_RUNG_ROWS: u32 = ${RUNG_ROWS}u;`, `const RING_NEAR: u32 = ${NEAR}u;`, `const RING_LAMPS: u32 = ${LAMPS}u;`].join('\n');

export interface Rungs { readonly rung: number; readonly each: number; readonly blocks: readonly VolumeBlock[] }
export interface NearRows { readonly r0: number; readonly wide: number; readonly across: number; readonly common: VolumeBlock; readonly lit: readonly Rungs[] }
export interface SheetLamp { readonly way: Vector3; readonly wideRad: number; readonly wm2: Vector3 }
export interface SheetTold {
  readonly book: RingBook;
  readonly sheet: number;
  readonly inv: number;
  readonly haze: number;
  readonly turnRad: number;
  readonly glow: Vector3;
  readonly lamps: readonly SheetLamp[];
  readonly common: VolumeBlock;
  readonly edge: VolumeBlock;
  readonly shine?: VolumeBlock;
  readonly back?: VolumeBlock;
  readonly lit: readonly Rungs[];
  readonly near?: NearRows;
}

export function sheetRows({ book, sheet, inv, haze, turnRad, glow, lamps, common, edge, shine, back, lit, near }: SheetTold, first: (key: string) => number | undefined): Float32Array {
  const out = new Float32Array(4 * ROWS), words = new Uint32Array(out.buffer), { rings } = book, { sheet: S, across } = book.sheets[sheet]!;
  const row = (at: number, ...values: number[]) => out.set(values, 4 * at);
  const at = (block?: VolumeBlock) => block ? first(block.key) ?? 0 : 0;
  row(0, S.r0 - .5 * S.dr, S.tau.length * S.dr, across, sheet ? 0 : rings.kind);
  row(1, ...rings.par);
  row(2, book.scale, rings.power, rings.surge, inv);
  row(3, ...book.dust[sheet]!, haze);
  row(4, ...glow, 11);
  row(5, Math.cos(turnRad), Math.sin(turnRad), Math.min(lamps.length, lit.length));
  words.set([at(common), at(edge), at(shine), at(back)], 4 * 6);
  const rungs = (from: number, all: readonly Rungs[]) => all.forEach(({ rung, each, blocks }, sun) => {
    row(from + 3 * sun, rung, each, blocks.length);
    words.set(blocks.map(at), 4 * (from + 3 * sun + 1));
  });
  rungs(RUNG_ROWS, lit);
  if (near) {
    row(NEAR, near.r0, near.wide, near.across);
    words[4 * NEAR + 3] = at(near.common);
    rungs(NEAR + 1, near.lit);
  }
  lamps.slice(0, LAMPS_HELD).forEach(({ way, wideRad, wm2 }, i) => { row(LAMPS + 2 * i, ...way, wideRad); row(LAMPS + 2 * i + 1, ...wm2.map(x => x / Math.PI)); });
  return out;
}
