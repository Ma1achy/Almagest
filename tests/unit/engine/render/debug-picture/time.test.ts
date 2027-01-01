import { expect, it } from 'vitest';
import { FlatTime } from '../../../../../src/engine/render/debug-picture/time.gpu';

const clock = () => {
  const counts: number[] = [], thing = { destroy() {} };
  Object.assign(globalThis, { GPUBufferUsage: { QUERY_RESOLVE: 1, COPY_SRC: 2, MAP_READ: 4, COPY_DST: 8 } });
  const device = {
    createQuerySet: ({ count }: { count: number }) => { counts.push(count); return thing; },
    createBuffer: ({ size }: { size: number }) => ({ size, ...thing }),
  } as unknown as GPUDevice;
  return { counts, time: new FlatTime(device, {}) };
};
it.each([1, 7, 2048, 2049, 6617, 20000])('reads the time of %i passes in one set that a device will make', passes => {
  const { counts, time } = clock();
  time.begin(passes);
  expect(Math.max(...counts)).toBeLessThanOrEqual(4096);
  const begun: number[] = [], ended: number[] = [];
  for (let i = 0; i < passes; i++) {
    const at = time.forPass(i);
    if (at?.beginningOfPassWriteIndex !== undefined) begun.push(at.beginningOfPassWriteIndex);
    if (at?.endOfPassWriteIndex !== undefined) ended.push(at.endOfPassWriteIndex);
    expect(begun.length - ended.length, 'a reading ends before the next begins').toBeLessThanOrEqual(1);
  }
  expect(begun).toEqual(begun.map((_, k) => 2 * k));
  expect(ended).toEqual(begun.map(k => k + 1));
  expect(2 * begun.length).toBe(counts.at(-1));
  if (passes <= 2048) expect(begun).toHaveLength(passes);
});

it('accounts for both allocated timestamp buffers after the pass count shrinks', () => {
  const { time } = clock();
  expect(time.bytes).toBe(0);
  time.begin(7);
  expect(time.bytes).toBe(2 * 7 * 2 * BigUint64Array.BYTES_PER_ELEMENT);
  time.begin(1);
  expect(time.bytes).toBe(2 * 7 * 2 * BigUint64Array.BYTES_PER_ELEMENT);
});
