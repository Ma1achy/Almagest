import { succeeded, type Result } from '../../../../core/result';
import type { FileFault } from '../../../../core/loading/held-file';
import type { Birth, Cells } from '../../../../makers/cosmos/discs/planet-forming-disc';
import { CORE, coarseNumbers, finishOf, flyOf, rowOf, sceneNumbers, SEED } from '../core';
import { optics } from '../optics';

// source: ./disc.wgsl, half floats hold the thin air of a disc when they count it so many times over, as the old march did
export const DENSITY_SCALE = 65536;
// source: OURS, some eight megabytes: a scale height of dust is four rows, a gap of a tenth of its radius two rings
export const CELLS_HELD: Cells = { shape: [160, 48, 128], octaves: 4, by: [8, 3, 8] };
// source: tests/unit/kinds/cosmos/birth-disc/volume.test.ts, the light of 48 000 packets stands within a tenth of that of ten times as many
export const PACKETS = 48000;
const PACKETS_A_PIECE = 250;

export interface DiscGrid { readonly shape: Cells['shape']; readonly data: Float32Array<ArrayBuffer> }
export interface DiscLight { readonly shape: Cells['shape']; readonly data: Float32Array<ArrayBuffer> }
export interface LightAsk { readonly birth: Birth; readonly um: readonly [number, number, number] }
type Made<T> = Result<T, FileFault>;

const cellsLit = ({ shape, by }: Cells): Cells['shape'] => [shape[0] / by[0], shape[1] / by[1], shape[2] / by[2]];

export async function* gridSteps(birth: Birth): AsyncGenerator<void, Made<DiscGrid>> {
  const ready = await CORE.soon();
  if (!ready.ok) return ready;
  const { shape, by } = CELLS_HELD, [radii, rows, round] = shape, numbers = sceneNumbers(birth, CELLS_HELD, null), all = new Uint16Array(4 * radii * rows * round);
  for (let j = 0; j < rows; j++) {
    all.set(rowOf(numbers, j, radii, DENSITY_SCALE, by, round).cells, 4 * j * radii * round);
    yield;
  }
  return succeeded({ shape, data: new Float32Array(all.buffer) });
}

export async function* lightSteps({ birth, um }: LightAsk, packets = PACKETS): AsyncGenerator<void, Made<DiscLight>> {
  const ready = await CORE.soon();
  if (!ready.ok) return ready;
  const { shape: [, rows, round], by } = CELLS_HELD, numbers = sceneNumbers(birth, CELLS_HELD, null), sums: Float64Array[] = [];
  for (let j = 0; j < rows; j++) { sums.push(rowOf(numbers, j, 1, 0, by, round).sums); yield; }
  const coarse = coarseNumbers(birth, CELLS_HELD, sums), shape = cellsLit(CELLS_HELD), cells = shape[0] * shape[1] * shape[2], flown = new Float64Array(12 * cells);
  for (const [band, one] of um.entries()) {
    const grains = optics(one).flat();
    for (let sent = 0, piece = 0; sent < packets; sent += PACKETS_A_PIECE, piece++) {
      const landed = flyOf(coarse, grains, PACKETS_A_PIECE, SEED + piece);
      for (let i = 0; i < 4 * cells; i++) flown[4 * cells * band + i]! += landed[i]!;
      yield;
    }
  }
  const table = finishOf(coarse, flown, Math.ceil(packets / PACKETS_A_PIECE) * PACKETS_A_PIECE), data = new Float32Array(8 * cells);
  for (let i = 0; i < cells; i++) data.set(table.subarray(6 * i, 6 * i + 3), 8 * i), data.set(table.subarray(6 * i + 3, 6 * i + 6), 8 * i + 4);
  return succeeded({ shape, data });
}

export async function wholeOf<T>(steps: AsyncGenerator<void, T>): Promise<T> {
  for (;;) { const next = await steps.next(); if (next.done) return next.value; }
}
