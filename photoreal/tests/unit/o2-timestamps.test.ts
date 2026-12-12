import { expect, it } from 'vitest';
import { decodeGpuTimestamps } from '../../src/photometric/renderer';

it('separates filter work and overlapping Metal tiler timestamps from fragment time', () => {
  const data = new BigUint64Array(64);
  let mask = 0;
  function slot(id: number, begin: number, end: number) {
    mask |= 1 << id;
    data[2 * id] = BigInt(begin) * 1000000n;
    data[2 * id + 1] = BigInt(end) * 1000000n;
  }
  // First filter uses the raster directly. The second needs motion blur.
  slot(20, 1, 2);
  slot(21, 4, 9);
  slot(23, 9, 15);
  slot(24, 15, 16);
  slot(25, 19, 23);
  slot(26, 1, 25);
  slot(27, 25, 31);
  slot(12, 31, 40);
  slot(18, 40, 41);
  slot(19, 1, 47);
  slot(13, 47, 77);
  slot(16, 1, 78);
  const frame = decodeGpuTimestamps(data, 0, mask);
  expect(frame.subpasses).toMatchObject({
    filterRasterMs: 16,
    filterSceneMs: 2,
    filterTelescopeMs: 12,
    sceneMs: 6,
    telescopeMs: 30,
    composeSkyMs: 1,
  });
  expect(frame.totalPassesMs).toBe(77);
  expect(frame.gpuSpanMs).toBe(77);
});
