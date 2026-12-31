import { expect, it, vi } from 'vitest';
import { FlatTime, MOST_QUERIES } from '../../../../../src/engine/render/debug-picture/time.gpu';

function clockOf(passes: number) {
  const asked: number[] = [];
  let times = new BigUint64Array(0);
  const device = {
    createQuerySet: ({ count }: { count: number }) => { asked.push(count); times = BigUint64Array.from({ length: count }, (_, i) => BigInt(i % 2) * 6_000_000n); return { destroy() {} }; },
    createBuffer: () => ({ destroy() {}, unmap() {}, mapAsync: () => Promise.resolve(), getMappedRange: () => times.buffer }),
  };
  vi.stubGlobal('GPUBufferUsage', {}); vi.stubGlobal('GPUMapMode', {});
  const clock = new FlatTime(device as unknown as GPUDevice, {});
  clock.begin(passes);
  return { clock, asked, stamps: Array.from({ length: passes }, (_, i) => clock.forPass(i)) };
}

it('times a picture of 960 by 540, its 2040 tiles in two passes each, with no more queries than a set may hold', async () => {
  const { clock, asked, stamps } = clockOf(4080);
  expect(Math.max(...asked)).toBeLessThanOrEqual(MOST_QUERIES);
  const begun = stamps.flatMap(s => s?.beginningOfPassWriteIndex ?? []), ended = stamps.flatMap(s => s?.endOfPassWriteIndex ?? []);
  expect(new Set([...begun, ...ended]).size).toBe(4080);
  clock.measure(1);
  await clock.pending;
  expect(clock.eachMs).toHaveLength(4080);
  expect(clock.eachMs.reduce((a, b) => a + b, 0)).toBeCloseTo(clock.ms!, 6);
});

it('times each pass by itself while there is room', () => {
  const { stamps } = clockOf(3);
  expect(stamps.map(s => [s!.beginningOfPassWriteIndex, s!.endOfPassWriteIndex])).toEqual([[0, 1], [2, 3], [4, 5]]);
});
