import { expect, it } from 'vitest';
import { samplePatch } from '../../../../../../src/kinds/planet/land/ground/patch';
import { world } from '../../../../../../src/kinds/planet/land/ground/relief';
import { filmGround } from '../../../../engine/film-ground';

it('shows no ripple of the climate that its points stand too far apart to follow', () => {
  const { ground } = filmGround(), { radiusM } = ground, land = ground.land!, w = world(land, radiusM);
  const roughK = (level: number) => {
    const curves: number[] = [];
    for (let k = 0; k < 12; k++) {
      const n = 2 ** level, { warmthK, heightM } = samplePatch(w, { face: 2, level, i: Math.floor(n * (.3 + .035 * k)), j: Math.floor(n * (.62 - .03 * k)), radiusM, land }, 4);
      // Where the ground lies level, neighbours may differ by the slow waves of the climate alone.
      for (let y = 0; y < 5; y++) for (let x = 1; x < 4; x++) {
        const a = 5 * y + x, high = [a - 1, a, a + 1].map(i => Math.max(heightM[i]!, 0));
        if (Math.max(...high) - Math.min(...high) < 30) curves.push(warmthK![a]! - (warmthK![a - 1]! + warmthK![a + 1]!) / 2);
      }
    }
    expect(curves.length).toBeGreaterThan(20);
    return Math.sqrt(curves.reduce((sum, v) => sum + v * v, 0) / curves.length);
  };
  const at = [8, 9, 10, 11].map(roughK);
  for (const v of at) expect(v).toBeLessThan(.25);
}, 120000);
