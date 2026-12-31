import { expect, it } from 'vitest';
import { pixelLight } from '../../../../../src/engine/render/picture/pixel-light.gpu';

it('tells a solid in the light, water over it, nothing met, and nothing laid', () => {
  const hit = new Float32Array(20), light = Float32Array.of(1, 2, 3, 9), at = (laid: boolean) => pixelLight(hit, light, laid);
  expect(at(true)).toEqual({ laid: true, solid: null, waterTriangle: null, shownWm2Sr: [1, 2, 3] });
  hit.set([1e7], 0); hit.set([0, 0, 1], 4); hit.set([1, 0, 0], 8); hit.set([2, 4, 8], 12); hit[19] = -7;
  expect(at(true)).toMatchObject({ solid: { distanceM: 1e7, normal: [0, 0, 1], leavingWm2Sr: [3, 4, 8], through: [0, 0, 0] }, waterTriangle: 6 });
  expect(at(false)).toEqual({ laid: false, solid: null, waterTriangle: null, shownWm2Sr: [1, 2, 3] });
});
