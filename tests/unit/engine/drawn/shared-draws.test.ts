import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { randF32, randU32 } from '../../../../src/core/random/rng';
import { Draws } from '../../../../src/engine/drawn/lines/rng';
import { flat, space } from '../../../../src/makers/land/terrain/noise';

it('uses the same counter for ink and light including a draw after a Gaussian pair', () => {
  const source = readFileSync('src/engine/drawn/lines/rng.ts', 'utf8');
  expect(source).not.toContain('function pcg4d');
  for (const seed of [0, 0x80000000, 0xffffffff]) {
    const draws = new Draws(seed, 15, 27);
    expect(draws.u32()).toBe(randU32(seed, 15, 27, 0));
    expect(draws.f32()).toBe(randF32(seed, 15, 27, 1));
    draws.gauss();
    expect(draws.u32()).toBe(randU32(seed, 15, 27, 4));
  }
});

it('uses the terrain field for forests, faces and landforms', () => {
  // source: the former flora noise at these coordinates and seeds before sharing the terrain implementation
  expect(flat(-1.25, .46, 345)).toBeCloseTo(-0.4198971386252117, 14);
  expect(space(.16, -4.4, .71, 148)).toBeCloseTo(0.6330451680092448, 14);
  for (const file of ['flora/forest/index', 'land/terrain/face', 'land/terrain/forest', 'land/terrain/floor', 'land/relief/forms']) {
    expect(readFileSync('src/makers/' + file + '.ts', 'utf8')).toMatch(/import \{ flat(, space)? \} from '(\.|\.\.\/terrain|\.\.\/\.\.\/land\/terrain)\/noise(\.ts)?'/);
  }
  expect(existsSync('src/makers/flora/old/' + 'noise.ts')).toBe(false);
});
