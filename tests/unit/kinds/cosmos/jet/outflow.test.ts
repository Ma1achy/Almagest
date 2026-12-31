import { expect, it } from 'vitest';
import { loadYoungStarFlow, sampleStoredFlow } from '../../../../../src/makers/cosmos/jets/stored-flow';
import { flowBricks } from '../../../../../src/kinds/cosmos/jet/outflow/bricks';

it('keeps every cell of the stored flow in its bricks, and its light whole', { timeout: 60_000 }, async () => {
  const piece = await loadYoungStarFlow();
  if (!piece.ok) throw new Error('The stored flow is not here');
  const { header, levels } = piece.value, { data, tables, bricks } = flowBricks(piece.value), words = new Uint32Array(data.buffer);
  const codeAt = (level: number, x: number, y: number, z: number) => {
    const [bx, by] = levels[level]!.dims.map(n => Math.ceil(n / 8)) as [number, number], word = words[tables[level]! + ((z >> 3) * by + (y >> 3)) * bx + (x >> 3)]!;
    return word & 0x80000000 ? words[bricks + 729 * (word & 0x7fffffff) + ((z & 7) * 9 + (y & 7)) * 9 + (x & 7)]! : 0;
  };
  for (const [level, { dims: [nx, ny, nz], texels }] of levels.entries()) {
    const all = new Uint32Array(texels.buffer);
    let wrong = 0;
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) wrong += Number(codeAt(level, x, y, z) !== all[i]);
    expect(wrong, 'level ' + level).toBe(0);
  }
  // source: cloud/live-jets live-jets/bake.py `total`, the light is measured as it is read, between the cells too
  const sums = [0, 0, 0], [nx, ny, nz] = levels[3]!.dims;
  for (let z = .25; z < nz; z += .5) for (let y = .25; y < ny; y += .5) for (let x = .25; x < nx; x += .5) {
    const seen = sampleStoredFlow(piece.value, 8 * x, 8 * y, 8 * z, 3);
    for (let c = 0; c < 3; c++) sums[c]! += 64 * seen[c]!;
  }
  header.lines.forEach((share, c) => { expect(sums[c]! / share).toBeCloseTo(1, 1); });
});

it('tells how far the next filled brick is', async () => {
  const piece = await loadYoungStarFlow();
  if (!piece.ok) throw new Error('The stored flow is not here');
  const { data, tables } = flowBricks(piece.value), words = new Uint32Array(data.buffer), [bx, by, bz] = [96, 16, 16];
  const word = (x: number, y: number, z: number) => words[tables[0]! + (z * by + y) * bx + x]!;
  for (let at = 0; at < bx * by * bz; at += 97) {
    const [x, y, z] = [at % bx, Math.floor(at / bx) % by, Math.floor(at / (bx * by))], clear = word(x, y, z);
    if (clear & 0x80000000) continue;
    let nearest = 255;
    for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) if (word(i, j, k) & 0x80000000) nearest = Math.min(nearest, Math.max(Math.abs(i - x), Math.abs(j - y), Math.abs(k - z)));
    expect(clear).toBe(nearest);
  }
});
