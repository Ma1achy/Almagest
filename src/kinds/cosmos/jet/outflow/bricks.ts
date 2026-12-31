import type { StoredFlowPiece } from '../../../../makers/cosmos/jets/stored-flow';

const SIDE = 8, HELD = SIDE + 1, WORDS = HELD ** 3, FILLED = 0x80000000, FARTHEST = 255;
export const BRICK_CONSTANTS = [`const OUTFLOW_SIDE: f32 = ${SIDE}.0;`, `const OUTFLOW_HELD: u32 = ${HELD}u;`, `const OUTFLOW_WORDS: u32 = ${WORDS}u;`, `const OUTFLOW_FILLED: u32 = ${FILLED}u;`].join('\n');

export interface FlowBricks {
  readonly data: Float32Array<ArrayBuffer>;
  readonly tables: readonly number[];
  readonly bricks: number;
  readonly header: StoredFlowPiece['header'];
}

type Dims = readonly [number, number, number];
const blocksOf = ([nx, ny, nz]: Dims): Dims => [Math.ceil(nx / SIDE), Math.ceil(ny / SIDE), Math.ceil(nz / SIDE)];

// source: Borgefors (1986), the chessboard distance in two sweeps
function emptyFor(filled: Uint8Array, [bx, by, bz]: Dims): Uint8Array {
  const far = Uint8Array.from(filled, f => f ? 0 : FARTHEST);
  const sweep = (way: 1 | -1) => {
    for (let i = way > 0 ? 0 : far.length - 1; i >= 0 && i < far.length; i += way) {
      const x = i % bx, y = Math.floor(i / bx) % by, z = Math.floor(i / (bx * by));
      for (let dz = -1; dz <= 0; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (dz === 0 && (dy > 0 || dy === 0 && dx >= 0)) continue;
        const X = x + way * dx, Y = y + way * dy, Z = z + way * dz;
        if (X >= 0 && Y >= 0 && Z >= 0 && X < bx && Y < by && Z < bz) far[i] = Math.min(far[i]!, far[(Z * by + Y) * bx + X]! + 1);
      }
    }
  };
  sweep(1);
  sweep(-1);
  return far;
}

export function flowBricks({ header, levels }: StoredFlowPiece): FlowBricks {
  const tables: number[] = [], filledBlocks: { level: number; block: number }[] = [], words: number[] = [];
  levels.forEach(({ dims, texels }, level) => {
    const [nx, ny, nz] = dims, blocks = blocksOf(dims), [bx, by, bz] = blocks, all = new Uint32Array(texels.buffer, texels.byteOffset, nx * ny * nz), filled = new Uint8Array(bx * by * bz);
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      if (!all[i]) continue;
      for (let kz = Math.max(0, z - 1) >> 3; kz <= z >> 3; kz++) for (let ky = Math.max(0, y - 1) >> 3; ky <= y >> 3; ky++) for (let kx = Math.max(0, x - 1) >> 3; kx <= x >> 3; kx++) filled[(kz * by + ky) * bx + kx] = 1;
    }
    const empty = emptyFor(filled, blocks);
    tables.push(words.length);
    for (let block = 0; block < filled.length; block++) words.push(filled[block] ? (FILLED | filledBlocks.push({ level, block }) - 1) >>> 0 : empty[block]!);
  });
  const bricks = words.length, out = new Uint32Array(4 * Math.ceil((bricks + WORDS * filledBlocks.length) / 4));
  out.set(words);
  filledBlocks.forEach(({ level, block }, at) => {
    const { dims: [nx, ny, nz], texels } = levels[level]!, [bx, by] = blocksOf([nx, ny, nz]), all = new Uint32Array(texels.buffer, texels.byteOffset, nx * ny * nz);
    const x0 = SIDE * (block % bx), y0 = SIDE * (Math.floor(block / bx) % by), z0 = SIDE * Math.floor(block / (bx * by));
    let to = bricks + WORDS * at;
    for (let z = z0; z < z0 + HELD; z++) for (let y = y0; y < y0 + HELD; y++) {
      const row = (Math.min(z, nz - 1) * ny + Math.min(y, ny - 1)) * nx;
      for (let x = x0; x < x0 + HELD; x++) out[to++] = all[row + Math.min(x, nx - 1)]!;
    }
  });
  return { data: new Float32Array(out.buffer), tables, bricks, header };
}
