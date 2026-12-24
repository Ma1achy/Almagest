import { expect, it } from 'vitest';
import { globeOf, livingSheet } from '../../../src/photometric/body/living/relief';
import { faceOf, texelM } from '../../../src/photometric/body/land/cube';
import { REACH, LAKE } from '../../../src/photometric/body/living/globe';
import { WORLDS } from '../../../src/photometric/body/living/record';
import type { V3 } from '../../../src/photometric/body/light';

it('no river or lake stands on a wall: the ground beside them has no cliff of its own making', () => {
  const R = 6.2e6, g = globeOf(WORLDS.wet, R), w = { planet: WORLDS.wet, radiusM: R, globe: g }, level = 11, texel = texelM(R, level), steepest: number[] = [];
  let wetTexels = 0;
  const look = (d: V3) => {
    const { face, u, v } = faceOf(d), n = 32 * 2 ** level, s = livingSheet(w, face, level, Math.floor((u + 1) * n) - 16, Math.floor((v + 1) * n) - 16, 33, 33);
    let top = 0; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const i = y * 33 + x; if (s.water[i]! > 0.5) wetTexels++; top = Math.max(top, Math.abs(s.h[i]! - s.h[i + 1]!) / texel, Math.abs(s.h[i]! - s.h[i + 33]!) / texel); }
    steepest.push(top);
  };
  for (let i = 0; i < 120; i++) { const o = Math.floor(i * g.rivers.length / REACH / 120) * REACH; look([g.rivers[o]!, g.rivers[o + 1]!, g.rivers[o + 2]!]); const l = Math.floor(i * g.lakes.length / LAKE / 120) * LAKE; look([g.lakes[l]!, g.lakes[l + 1]!, g.lakes[l + 2]!]); }
  steepest.sort((a, b) => a - b);
  expect(wetTexels).toBeGreaterThan(3000);
  expect(steepest[Math.floor(steepest.length * 0.9)]!).toBeLessThan(1.6); expect(steepest[steepest.length - 1]!).toBeLessThan(4);
});
