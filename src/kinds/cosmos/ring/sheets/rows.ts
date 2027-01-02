import type { Vector3 } from '../../../../core/math/vec';
import type { NamedRows } from '../../../../engine/render/picture/named-rows';
import type { VolumeBlock } from '../../../../engine/render/picture/volume-store';
import type { RingPicture } from '../jobs';
import type { RingBook } from '../book';

// source: ./sheet.wgsl and engine/render/volume/rings/cast.wgsl, the rows of one sheet
export const RUNGS_HELD = 8;
const RUNG_ROWS = 7, NEAR = 13, LAMPS = 20;
export const LAMPS_HELD = 2;
const ROWS = LAMPS + 2 * LAMPS_HELD;
export const SHEET_CONSTANTS = [`const RING_RUNG_ROWS: u32 = ${RUNG_ROWS}u;`, `const RING_NEAR: u32 = ${NEAR}u;`, `const RING_LAMPS: u32 = ${LAMPS}u;`].join('\n');

export interface Rungs { readonly rung: number; readonly each: number; readonly blocks: readonly VolumeBlock[] }
export interface NearRows { readonly come?: number; readonly r0: number; readonly wide: number; readonly across: number; readonly common: VolumeBlock; readonly lit: readonly Rungs[] }
export interface SheetLamp { readonly way: Vector3; readonly wideRad: number; readonly wm2: Vector3 }
export interface SheetTold {
  readonly book: RingPicture | RingBook;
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
  readonly come?: number;
  readonly near?: NearRows;
}

export function sheetRows({ book, sheet, inv, haze, turnRad, glow, lamps, common, edge, shine, back, lit, near, come = 1 }: SheetTold): Pick<NamedRows, 'data' | 'points' | 'light'> {
  const out = new Float32Array(4 * ROWS), points: { word: number; key: string }[] = [], { rings } = book, ringsheet = book.sheets[sheet]!;
  const { r0, dr, count } = 'sheet' in ringsheet
    ? { r0: ringsheet.sheet.r0, dr: ringsheet.sheet.dr, count: ringsheet.sheet.tau.length } : ringsheet;
  const row = (at: number, ...values: number[]) => out.set(values, 4 * at);
  const point = (word: number, block?: VolumeBlock) => { if (block) points.push({ word, key: block.key }); };
  row(0, r0 - .5 * dr, count * dr, ringsheet.across, sheet ? 0 : rings.kind);
  row(1, ...rings.par);
  row(2, book.scale, rings.power, rings.surge, inv);
  row(3, ...book.dust[sheet]!, haze);
  row(4, ...glow, 11);
  row(5, Math.cos(turnRad), Math.sin(turnRad), Math.min(lamps.length, lit.length), come);
  [common, edge, shine, back].forEach((block, i) => point(4 * 6 + i, block));
  const rungs = (from: number, all: readonly Rungs[], come = 1) => all.forEach(({ rung, each, blocks }, sun) => {
    row(from + 3 * sun, rung, each, blocks.length, come);
    blocks.forEach((block, i) => point(4 * (from + 3 * sun + 1) + i, block));
  });
  rungs(RUNG_ROWS, lit);
  if (near) {
    row(NEAR, near.r0, near.wide, near.across);
    point(4 * NEAR + 3, near.common);
    rungs(NEAR + 1, near.lit, near.come);
  }
  lamps.slice(0, LAMPS_HELD).forEach(({ way, wideRad, wm2 }, i) => { row(LAMPS + 2 * i, ...way, wideRad); row(LAMPS + 2 * i + 1, ...wm2.map(x => x / Math.PI)); });
  return { data: out, points, light: [4, ...lamps.slice(0, LAMPS_HELD).map((_, i) => LAMPS + 2 * i + 1)] };
}
