import { WATER_VERTEX_WORDS, type FlatScene } from '../../../src/engine/render/debug-picture/scene';

const row = new Float32Array(WATER_VERTEX_WORDS), rowWords = new Uint32Array(row.buffer);
export function waterVertex(flat: FlatScene, frame: number, point: readonly number[], words: ArrayLike<number>) {
  row.fill(0);
  point.forEach((x, k) => { row[k] = x; row[k + 4] = x - Math.fround(x); });
  rowWords[7] = frame;
  row.set(words, 8);
  flat.water.lay(rowWords);
}
export const waveTable = (flat: FlatScene, rows: readonly (readonly number[])[]) => flat.waves.lay(new Uint32Array(Float32Array.from(rows.flat()).buffer));
