import { WATER_VERTEX_WORDS, type FlatScene } from '../../../src/engine/render/debug-picture/scene';

const row = new Float32Array(WATER_VERTEX_WORDS), one = { floats: row, words: new Uint32Array(row.buffer), from: new Uint8Array(1), order: new Uint16Array(1) };
export function waterVertex(flat: FlatScene, frame: number, point: readonly number[], words: ArrayLike<number>) {
  row.fill(0);
  point.forEach((x, k) => { row[k] = x; row[k + 4] = x - Math.fround(x); });
  one.words[7] = frame;
  row.set(words, 8);
  flat.waterBlock(one);
}
export const waveTable = (flat: FlatScene, rows: readonly (readonly number[])[]) => flat.waveTable(Float32Array.from(rows.flat()));
