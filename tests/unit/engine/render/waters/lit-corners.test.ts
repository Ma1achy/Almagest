import { expect, it, vi } from 'vitest';
import { LitCorners } from '../../../../../src/engine/render/waters/lit-corners.gpu';
import { valueOf } from '../../../names/value';

it('marks the water by the corners that stand in the light picture until newer ones have arrived', () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8 });
  const writeBuffer = vi.fn(), device = { createBuffer: ({ size }: { size: number }) => ({ size, destroy() {} }), queue: { writeBuffer } } as unknown as GPUDevice;
  const rows = (first: number, count: number) => ({ words: Uint32Array.from({ length: 10 * count }, (_, i) => first + i), count, stride: 10 });
  const lit = new LitCorners(device);
  lit.give(rows(0, 3));
  expect(valueOf(lit.buffer())).toBeUndefined();
  lit.stand();
  expect(valueOf(lit.buffer())!.count).toBe(3);
  expect([...writeBuffer.mock.calls[0]![2]].slice(6, 10)).toEqual([6, 7, 10, 11]);
  lit.give(rows(100, 6));
  expect(valueOf(lit.buffer())!.count).toBe(3);
  expect(writeBuffer).toHaveBeenCalledTimes(1);
  lit.stand();
  expect(valueOf(lit.buffer())!.count).toBe(6);
  expect(writeBuffer).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});
