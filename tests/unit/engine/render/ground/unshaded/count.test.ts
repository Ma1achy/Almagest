import { expect, it } from 'vitest';
import { unshadedCode } from '../../../../../../src/engine/render/ground/unshaded/count.gpu';
import { able, drawNative } from '../../../../helpers/native';
import { validateWgsl } from '../../../../helpers/native/validate';

const W = 16, H = 8, HIT_WORDS = 20;
// source: OURS, the processor has no textures, so the names lie in a list there; all else is the text that the chip runs
const code = unshadedCode.replace('var groundIdentity: texture_2d<u32>;', 'var<storage, read> groundIdentity: array<vec4u>;')
  .replace('textureDimensions(groundIdentity)', `vec2u(${W}u, ${H}u)`).replace('textureLoad(groundIdentity, id.xy, 0).x', 'groundIdentity[at].x');

it.runIf(able)('counts the pixels that name a page and have no light of it, and tells the last', () => {
  validateWgsl('unshaded-ground', unshadedCode);
  const names = new Uint32Array(4 * W * H), hits = new Float32Array(HIT_WORDS * W * H);
  const count = () => [...new Uint32Array(drawNative(code, [names, hits, new Uint32Array(2)], [W, H], 1).buffer).slice(0, 2)];
  expect(count()).toEqual([0, 0]);
  for (let n = 0; n < W * H; n++) if (n % 3) { names[4 * n] = 7; hits[HIT_WORDS * n] = 5e6; }
  expect(count()).toEqual([0, 0]);
  for (const n of [2 * W + 4, 2 * W + 5, 5 * W + 1]) { names[4 * n] = 9; hits[HIT_WORDS * n] = 0; }
  expect(count()).toEqual([3, 5 * W + 2]);
});
