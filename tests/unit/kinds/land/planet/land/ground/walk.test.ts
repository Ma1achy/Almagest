import { expect, it, vi } from 'vitest';
import * as sight from '../../../../../../../src/kinds/land/planet/land/ground/ask';
import { choose, UNMADE_KM } from '../../../../../../../src/kinds/land/planet/land/ground/choose';
import { BOTTOM_M } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { PageTable } from '../../../../../../../src/kinds/land/planet/land/page/table';
import type { GroundView } from '../../../../../../../src/kinds/land/planet/land/ground/ask';

it('leaves room for complete ground families only', () => {
  const table = new PageTable(64);
  for (let face = 0; face < 6; face++) table.take({ ball: 0, face, level: 0, i: 0, j: 0 }, 0);
  const heights = { low: new Float32Array(64), high: new Float32Array(64) };
  const view: GroundView = { eye: [0, 0, 1001], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], focalPx: 1000, widthPx: 1512, heightPx: 945 };
  const ask = (most: number) => choose(table, heights, 0, 1000, [view], 1.2, most);
  expect(ask(9)).toHaveLength(6);
  expect(ask(10)).toHaveLength(10);
  expect(ask(13)).toEqual(ask(10));
});

it('rules out patches behind the horizon by the deepest ground there can be, until all six faces have a measured floor', () => {
  expect(1000 * UNMADE_KM).toBeLessThan(BOTTOM_M);
  const reads = vi.spyOn(sight, 'reads');
  const table = new PageTable(64);
  const heights = { low: new Float32Array(64).fill(-2), high: new Float32Array(64) };
  const eye: GroundView = { eye: [0, 0, 1001], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], focalPx: 1000, widthPx: 1512, heightPx: 945 };
  const radiusKm = 1000;
  for (let face = 0; face < 6; face++) {
    table.take({ ball: 0, face, level: 0, i: 0, j: 0 }, 0);
    reads.mockClear();
    choose(table, heights, 0, radiusKm, [eye], 1.2, 64, 1);
    expect(reads.mock.calls[0]![2]).toBe(face < 5 ? UNMADE_KM : -2);
  }
  reads.mockRestore();
});
