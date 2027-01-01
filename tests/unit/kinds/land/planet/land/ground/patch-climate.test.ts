import { expect, it } from 'vitest';
import { samplePatch } from '../../../../../../../src/kinds/land/planet/land/ground/patch';
import { world, type Land } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { surfaceOf } from '../../../../../../../src/session/deep-field/dated-surface';
import { wetWorld } from '../wet-world';
import { filmWorld } from '../../../../../engine/simulate/life/film-ground';

it('shows no ripple of the climate that its points stand too far apart to follow', () => {
  const { land, radiusM } = filmWorld();
  checkClimate(land, radiusM);
});

it('keeps the same climate resolution on a wet world found by rule', () => {
  const { system, body } = wetWorld();
  const { land, radiusM } = surfaceOf(system, body, 0n);
  expect(land?.planet).toBeDefined();
  checkClimate(land!, radiusM);
});

function checkClimate(land: Land, radiusM: number) {
  const w = world(land, radiusM);
  const roughK = (level: number) => {
    const curves: number[] = [];
    for (let k = 0; k < 12; k++) {
      const n = 2 ** level, { warmthK, heightM } = samplePatch(w, { face: 2, level, i: Math.floor(n * (.3 + .035 * k)), j: Math.floor(n * (.62 - .03 * k)), radiusM, land }, 4);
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
}
