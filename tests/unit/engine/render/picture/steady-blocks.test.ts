import { expect, it } from 'vitest';
import { contentMark, steadyBlocks } from '../../../../../src/engine/render/picture/steady-blocks';

it('keeps a block that has not changed, and marks a set by what is in it', () => {
  const steady = steadyBlocks(), first = steady('a', new Float32Array([1, 2]));
  expect(steady('a', new Float32Array([1, 2]))).toBe(first);
  expect(steady('a', new Float32Array([1, 3])).revision).not.toBe(first.revision);
  const some = contentMark(['ring/1', undefined]), more = contentMark(['ring/1', 'ring/2']);
  expect(some.key).not.toBe(more.key);
  expect(contentMark(['ring/1', undefined]).key).toBe(some.key);
});
