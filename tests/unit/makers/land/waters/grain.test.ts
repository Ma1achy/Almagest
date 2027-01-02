import { expect, it } from 'vitest';
import { GRAIN_CELLS, GRAIN_PATTERNS, GRAIN_TEXELS, shoreGrainTile } from '../../../../../src/makers/land/waters/shore/grain';

const at = (x: number, y: number, z: number, pattern: number) => shoreGrainTile()[GRAIN_PATTERNS * (((z + GRAIN_TEXELS) % GRAIN_TEXELS * GRAIN_TEXELS + (y + GRAIN_TEXELS) % GRAIN_TEXELS) * GRAIN_TEXELS + (x + GRAIN_TEXELS) % GRAIN_TEXELS) + pattern]! / 127;

it('joins at every border as smoothly as inside', () => {
  const steepest = (edge: number) => {
    let most = 0;
    for (let a = 0; a < GRAIN_TEXELS; a++) for (let b = 0; b < GRAIN_TEXELS; b++) for (let pattern = 0; pattern < GRAIN_PATTERNS; pattern++) {
      most = Math.max(most, Math.abs(at(edge, a, b, pattern) - at(edge - 1, a, b, pattern)), Math.abs(at(a, edge, b, pattern) - at(a, edge - 1, b, pattern)), Math.abs(at(a, b, edge, pattern) - at(a, b, edge - 1, pattern)));
    }
    return most;
  };
  const inside = Math.max(...Array.from({ length: GRAIN_TEXELS / GRAIN_CELLS }, (_, i) => steepest(GRAIN_TEXELS / 2 + i)));
  for (let i = 0; i < GRAIN_TEXELS / GRAIN_CELLS; i++) expect(steepest(i)).toBeLessThan(1.25 * inside);
});

it('holds four patterns that swing about nought and know nothing of each other', () => {
  const tile = shoreGrainTile(), texels = GRAIN_TEXELS ** 3;
  const mean = (of: (i: number) => number) => { let sum = 0; for (let i = 0; i < texels; i++) sum += of(GRAIN_PATTERNS * i); return sum / texels; };
  for (let a = 0; a < GRAIN_PATTERNS; a++) {
    const own = mean(i => tile[i + a]! ** 2);
    expect(Math.abs(mean(i => tile[i + a]!)) / Math.sqrt(own)).toBeLessThan(0.05);
    for (let b = 0; b < a; b++) expect(Math.abs(mean(i => tile[i + a]! * tile[i + b]!)) / own).toBeLessThan(0.05);
  }
});
