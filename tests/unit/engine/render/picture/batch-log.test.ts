import { expect, it } from 'vitest';
import { BatchLog, tileOrder, unsoundOf, wholeNumbers } from '../../../../../src/engine/render/picture/batch-log';
import { tellLost } from '../../../../../src/engine/render/picture/work-bounds';

const TILES = 1000, SPREAD = 619, ACROSS = 40, order = tileOrder(TILES, SPREAD, ACROSS);
const stores = (table: number, volumes = '0/0/0', unsound: string[] = []) => ({ table, volumes, unsound });

it('names the batches that asked for a ray, and the stores they read', () => {
  const log = new BatchLog(), tile = order(621), x = 16 * (tile % ACROSS) + 4, y = 16 * Math.floor(tile / ACROSS) + 4;
  log.add([{ firstTile: 0, tileBatch: 616, stride: 16 }], order, stores(3));
  log.add([{ firstTile: 616, tileBatch: 155, stride: 16 }], order, stores(3, '5/8/0', ['the views']));
  log.add([{ firstTile: 771, tileBatch: 229, stride: 16 }], order, stores(3));
  expect(log.of(x, y, tile)).toBe('places 616 to 770, stride 16, 1 frames ago, table 3, volumes 5/8/0, no number in the views');
  log.add([{ firstTile: 600, tileBatch: 100, stride: 8 }], order, stores(4));
  expect(log.of(x, y, tile)).toBe('places 600 to 699, stride 8, 0 frames ago, table 4, volumes 0/0/0; before it places 616 to 770, stride 16, 2 frames ago, table 3, volumes 5/8/0, no number in the views');
  expect(log.of(x + 1, y, tile), 'no ray of a lattice stands there').toBe('');
  const faults: string[] = [];
  tellLost(faults, { entries: 0, points: 0, cutRays: 0, fullRays: 0, unsound: { pixels: 2, x, y, asked: 'places 1 to 2' } });
  expect(faults).toEqual([`Light that is infinite or no number: 2 pixels, one at ${x} ${y}, asked for in places 1 to 2`]);
});

it('finds what is no number among values', () => {
  expect(wholeNumbers([0, -1, 1e38])).toBe(true);
  expect(wholeNumbers(Float32Array.of(0, NaN))).toBe(false);
  expect(wholeNumbers([Infinity])).toBe(false);
  const volume = (address: string, params: number[], more?: number[]) => ({ address, params, more });
  expect(unsoundOf({ volumes: [volume('a', [1]), volume('b', [NaN]), volume('c', [1], [Infinity])], framePoints: [{ address: 'd', powerW: [0, NaN, 0] }, { address: 'e', powerW: [1, 1, 1] }] })).toEqual(['b', 'c', 'd']);
});
