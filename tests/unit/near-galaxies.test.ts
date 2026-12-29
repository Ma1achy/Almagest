import { expect, it } from 'vitest';
import { HEADER_BYTES, headerTable, localBytes, localTable, neighbours } from '../../src/photometric/near-galaxies';
import { sharpReach } from '../../src/universe/sky';

it('draws a sparse, camera-independent local environment in kpc', () => {
  let bright = 0;
  for (let seed = 1; seed <= 100; seed++) for (const m of neighbours(seed * 137)) {
    const r = Math.hypot(m.x, m.y, m.z);
    if (r < 22 || r > 2000 || m.re <= 0 || m.re > r) throw new Error('Invalid group profile');
    if (r < 300 && m.mr < -14) bright++;
  }
  expect(bright / 100).toBeGreaterThan(2); expect(bright / 100).toBeLessThan(6); expect(neighbours(628)).toEqual(neighbours(628));
});
it('has an empty table where no surroundings are asked for, and tells the shader where the far ones begin', () => {
  const none = localTable(4.7, 0, [], [.65, .55, .45], []), some = localTable(4.7, 0, [], [.65, .55, .45], neighbours(3));
  expect(none[0]).toBe(0); expect(some[0]).toBeGreaterThan(10); expect(none[3]).toBe(localBytes / 16); expect(headerTable()[15]).toBe(HEADER_BYTES / 16);
  expect([...some.subarray(4, 4 + 12 * some[0]!)].every(Number.isFinite)).toBe(true);
});
it('bounds the sharp part of a galaxy: none where it is wide and smooth', () => {
  expect(sharpReach(1, 1, 1, false)).toBeGreaterThan(0); expect(sharpReach(100, 1, 1, false)).toBe(0); expect(sharpReach(20, 1, 1, true)).toBeGreaterThan(20);
});
