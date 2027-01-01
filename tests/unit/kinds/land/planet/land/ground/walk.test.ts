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

it('asks for the sea as finely as its surface bends to the eye or changes from place to place, and for no bed under deep water', () => {
  const radiusKm = 6371, room = 4096;
  const pages = (overM: number, depthKm: number, waterKm?: number) => {
    const low = new Float32Array(room).fill(-depthKm), high = new Float32Array(room).fill(-depthKm);
    const view: GroundView = { eye: [0, 0, radiusKm + overM / 1000], axes: [[1, 0, 0], [0, 0, -1], [0, 1, 0]], focalPx: 1100, widthPx: 960, heightPx: 600 };
    const table = new PageTable(room), walk = () => choose(table, { low, high, ...waterKm !== undefined && { waterKm } }, 0, radiusKm, [view], 1.2, Infinity, 25);
    for (let n = 0; n < 26; n++) for (const { name, slot } of walk()) if (slot < 0) table.take(name, 0);
    return walk().map(({ name }) => name);
  };
  for (const overM of [0.14, 3.2, 60, 2000]) {
    const sea = pages(overM, 0.2, 0), finest = Math.max(...sea.map(({ level }) => level)), stepM = 16 * 1000 * sight.texelKm(radiusKm)(finest);
    console.log(overM, 'm over the sea:', sea.length, 'pages, finest', finest, 'its corners', stepM.toFixed(0), 'm apart');
    expect(sea.length).toBeLessThan(500);
    expect(stepM ** 2 / (8 * 1000 * radiusKm) * 1100 / overM).toBeLessThan(0.51);
  }
  // source: Pope and Fry 1997, light comes back from a bed 50 m deep
  expect(pages(3.2, 0.05, 0).length).toBeGreaterThan(2 * pages(3.2, 0.2, 0).length);
});
