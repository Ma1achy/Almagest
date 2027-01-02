import { BlockCover } from '../../../../../src/makers/land/surfaces/relief/regolith';
import { expect, it } from 'vitest';
import { fbm, lost } from '../../../../../src/makers/land/surfaces/core';
import type { Vector3 } from '../../../../../src/core/math/vec';

it('keeps the broad sum of the hills for flooding without adding its slope twice', () => {
  const at: Vector3 = [134732, -39857, 5421], broad = { shortestM: 1e4, heightM: NaN };
  for (const texelM of [1, 330, 5000, 11000, 40000]) {
    const level = fbm(at, 45000, 160, 1.1, texelM, 109, broad.shortestM);
    lost.v = 0;
    const height = fbm(at, 45000, 160, 1.1, texelM, 109, 1), slope = lost.v;
    lost.v = 0;
    expect(fbm(at, 45000, 160, 1.1, texelM, 109, 1, broad)).toBe(height);
    expect(broad.heightM).toBe(level);
    expect(lost.v).toBe(slope);
  }
});

it('returns the same finite soil depth on a cold and a warm read', () => {
  const cover = new BlockCover().start(.009321);
  cover.flood(.002341, .37);
  const first = cover.soilM;
  expect(first).toBeGreaterThan(0);
  expect(cover.soilM).toBe(first);
});
