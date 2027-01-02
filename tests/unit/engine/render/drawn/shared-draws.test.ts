import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { randF32, randU32 } from '../../../../../src/core/random/rng';
import { Draws } from '../../../../../src/engine/render/drawn/lines/rng';
import { dustTau } from '../../../../../src/engine/render/drawn/lines/galaxy/dust';
import { STAR_ASTERISK } from '../../../../../src/engine/render/drawn/lines/classes';
import { starPools } from '../../../../../src/engine/render/drawn/lines/sky/star-pool';
import type { DrawingsMeta } from '../../../../../src/engine/render/drawn/lines/variation';
import { flat, space } from '../../../../../src/makers/land/terrain/cover/noise';

it('uses the same dust column for the sky sprites and projected marks', () => {
  expect(dustTau(0, 0, 0, 1, 1)).toBeCloseTo(0.54, 6);
  expect(dustTau(0, 0, 0, 0, 1)).toBe(54);
  expect(dustTau(0, 0, 1, 0, 1)).toBe(0);
  for (const path of ['lines/sky/stars.ts', 'sheets/marks/project-kernel.ts']) {
    const source = readFileSync('src/engine/render/drawn/' + path, 'utf8');
    expect(source).toMatch(/import \{ dustTau \} from '.+\/galaxy\/dust'/);
    expect(source).not.toContain('function dustTau');
  }
});

it('keeps the asterisk bit and reserves bursts for the sprite pool', () => {
  const meta: DrawingsMeta = {
    dots: { src: [], size: [] }, knots: { count: 0 }, stars: { count: 0 }, cores: { kind: [], style: [] },
    vectors: { sstars: { n: 4, src: [], vec: [], kind: ['point', 'asterisk', 'outline', 'burst'] } },
  };
  expect(starPools(meta, true)).toEqual({ small: [0, STAR_ASTERISK + 1], bright: [2, 3] });
  expect(starPools(meta, false)).toEqual({ small: [0, STAR_ASTERISK + 1, 3], bright: [2] });
  for (const path of ['lines/sky/stars.ts', 'sheets/galaxy.ts']) {
    expect(readFileSync('src/engine/render/drawn/' + path, 'utf8')).not.toContain('function starPools');
  }
});

it('uses the same counter for ink and light including a draw after a Gaussian pair', () => {
  const source = readFileSync('src/engine/render/drawn/lines/rng.ts', 'utf8');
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
  for (const [file, noise] of [
    ['src/makers/life/flora/forest/index.ts', '../../../land/terrain/cover/noise'],
    ['src/makers/land/terrain/cover/face.ts', './noise.ts'],
    ['src/makers/land/terrain/cover/forest.ts', './noise.ts'],
    ['src/makers/land/terrain/cover/floor.ts', './noise.ts'],
    ['src/makers/land/terrain/relief/forms.ts', '../cover/noise.ts'],
  ] as const) {
    expect(readFileSync(file, 'utf8')).toContain(`from '${noise}'`);
  }
  expect(existsSync('src/makers/life/flora/old/' + 'noise.ts')).toBe(false);
});
