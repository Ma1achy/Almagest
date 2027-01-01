import { expect, it } from 'vitest';
import { gatherCode } from '../../../../../src/engine/render/camera/developed/code';
import { drawNative } from '../../../helpers/native';

it('hands no pixel without a number to the glow, which would spread it', () => {
  const W = 8, H = 1, words = 12, light = new Float32Array(W * H * words), bad = [Number.NaN, Infinity, -Infinity];
  for (let i = 0; i < W; i++) light.set([1, 2, 3], words * i);
  bad.forEach((x, i) => { light[words * (2 * i + 1) + i] = x; });
  const size = new Uint32Array(8);
  size.set([W, H, 0]);
  new Float32Array(size.buffer).set([1e9, 1, 1, 1, 1], 3);
  const flux = drawNative(gatherCode(), [size, light, new Float32Array(4 * W * H)], [W, H], 2);
  for (let i = 0; i < W; i++) expect([...flux.slice(4 * i, 4 * i + 3)], String(i)).toEqual(i % 2 && i < 6 ? [0, 0, 0] : [1, 2, 3]);
});
