import { succeeded, type Result } from '../../../../core/result';
import type { FileFault } from '../../../../core/loading/held-file';
import type { Cells } from '../../../../makers/cosmos/discs/planet-forming-disc';
import { CORE, coarseNumbers, finishOf, flyOf, SEED } from '../core';
import { laidOf, type Dust } from './dust';

// source: ./disc.wgsl, half floats hold the thin air of a disc when they count it so many times over, as the old march did
export const DENSITY_SCALE = 65536;
// source: tests/unit/kinds/cosmos/birth-disc/volume.test.ts, the light of 48 000 packets stands within a tenth of that of ten times as many
export const PACKETS = 48000;
const PACKETS_A_PIECE = 250;

export interface DiscGrid { readonly shape: Cells['shape']; /** One row more, of the largest grains. */ readonly sand: boolean; readonly data: Float32Array<ArrayBuffer> }
export interface DiscLight { readonly shape: Cells['shape']; readonly data: Float32Array<ArrayBuffer> }
export interface LightAsk { readonly birth: Dust; readonly um: readonly [number, number, number] }
type Made<T> = Result<T, FileFault>;

const cellsLit = ({ shape, by }: Cells): Cells['shape'] => [shape[0] / by[0], shape[1] / by[1], shape[2] / by[2]];

export async function* gridSteps(birth: Dust): AsyncGenerator<void, Made<DiscGrid>> {
  const ready = await CORE.soon();
  if (!ready.ok) return ready;
  const { cells: { shape }, rows: rowsOf } = laidOf(birth), [radii, rows, round] = shape, laid = await rowsOf(), ring = 4 * radii * round;
  if (!laid.ok) return laid;
  const sand = laid.value.sand?.(), all = new Uint16Array(ring * (rows + Number(!!sand)));
  if (sand) all.set(sand, ring * rows);
  yield;
  for (let j = 0; j < rows; j++) {
    all.set(laid.value.at(j, radii, DENSITY_SCALE).cells, ring * j);
    yield;
  }
  return succeeded({ shape, sand: !!sand, data: new Float32Array(all.buffer) });
}

export async function* lightSteps({ birth, um }: LightAsk, packets = PACKETS): AsyncGenerator<void, Made<DiscLight>> {
  const ready = await CORE.soon();
  if (!ready.ok) return ready;
  const laid = laidOf(birth), { cells } = laid, [, rows] = cells.shape, rowAt = await laid.rows(), sums: Float64Array[] = [];
  if (!rowAt.ok) return rowAt;
  for (let j = 0; j < rows; j++) { sums.push(rowAt.value.at(j, 1, 0).sums); yield; }
  const coarse = coarseNumbers(laid, cells, sums), shape = cellsLit(cells), count = shape[0] * shape[1] * shape[2], flown = new Float64Array(12 * count);
  for (const [band, one] of um.entries()) {
    const grains = laid.grains(one).flat();
    for (let sent = 0, piece = 0; sent < packets; sent += PACKETS_A_PIECE, piece++) {
      const landed = flyOf(coarse, grains, PACKETS_A_PIECE, SEED + piece);
      for (let i = 0; i < 4 * count; i++) flown[4 * count * band + i]! += landed[i]!;
      yield;
    }
  }
  const table = finishOf(coarse, flown, Math.ceil(packets / PACKETS_A_PIECE) * PACKETS_A_PIECE, laid.second), data = new Float32Array(8 * count);
  for (let i = 0; i < count; i++) data.set(table.subarray(6 * i, 6 * i + 3), 8 * i), data.set(table.subarray(6 * i + 3, 6 * i + 6), 8 * i + 4);
  return succeeded({ shape, data });
}

export async function wholeOf<T>(steps: AsyncGenerator<void, T>): Promise<T> {
  for (;;) { const next = await steps.next(); if (next.done) return next.value; }
}
