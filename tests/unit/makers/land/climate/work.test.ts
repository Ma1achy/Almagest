import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { MONTHS, gridOf, buildWorldClimate } from '../../../../../src/makers/land/climate';
import { broad, large } from '../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { towerOf } from '../../../../../src/makers/land/climate/tower';
import { CLIMATES } from './worlds';

it('looks up each fine cell on the coarse grid once for all seasonal fields', () => {
  const coarse = gridOf(8), fine = gridOf(16);
  const stencil = vi.spyOn(coarse, 'four');
  try {
    buildWorldClimate(CLIMATES.thinAir, () => 0);
    expect(stencil).toHaveBeenCalledTimes(fine.c);
  } finally {
    stencil.mockRestore();
  }
});

// source: whole solution and seasonal rivers from the unoptimised solver, d5d30a2de.
const baseline = [
  ['terra', 'fc119f0c7b70d66a84d80ea6716d912387be36ac9874f26c025401b79eac57ec'],
  ['terraIce', 'e1f391bf5b42c303fc58a0f74ab7277b21a47a6b91e6db50da5a9b971896ed21'],
  ['eyeball', '5606d51247d294fdd48c11c5ee05420ec69f7d85535ece127cb8f1e5bd9603e5'],
  ['thickAir', '50a9aa0c8ecd6b2ca9f213724f34044f7defc319c75347ea176e155fb796b7a1'],
  ['thinAir', '095c5eaf89ccecb5aefaa41da5dda573a45f6fdce5fdc86657b659d5698663b7'],
] as const;

it.each(baseline)('keeps the %s climate and seasonal rivers bit for bit', (kind, expected) => {
  const record = CLIMATES[kind];
  const planet = { ...WORLDS.wet, seed: 1, gravity: record.gravityMS2 };
  const climate = buildWorldClimate(record, point => broad(large(planet, point), 0, planet));
  const hash = createHash('sha256');
  function append(value: unknown): void {
    if (ArrayBuffer.isView(value)) {
      hash.update(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    } else if (value && typeof value === 'object') {
      for (const field of Object.values(value)) append(field);
    } else {
      hash.update(JSON.stringify(value) ?? '');
    }
  }
  append(climate);
  expect(hash.digest('hex')).toBe(expected);
});

it('reuses the fine-grid transport within each month’s heat and water solves', () => {
  const tower = towerOf(16);
  const edges = vi.spyOn(tower, 'prepareEdges');
  const diagonal = vi.spyOn(tower, 'prepareOwn');
  try {
    buildWorldClimate(CLIMATES.terra, ([x]) => x > 0 ? 100 : -100);
    const months = 2 * MONTHS;
    expect(diagonal.mock.calls.length - edges.mock.calls.length).toBeGreaterThanOrEqual(months * (2 + 3));
  } finally {
    edges.mockRestore();
    diagonal.mockRestore();
  }
});
