import { expect, it, vi } from 'vitest';
import { LitCorners } from '../../../../../src/engine/render/waters/lit-corners.gpu';
import type { FlatSpace } from '../../../../../src/engine/render/debug-picture/scene';
import { valueOf } from '../../../names/value';

const space = (id: string) => ({ frame: { id }, cell: [0, 0, 0] }) as unknown as FlatSpace;

it('marks the water by the corners that stand in the light picture until newer ones have arrived', () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8 });
  const writeBuffer = vi.fn(), device = { createBuffer: ({ size }: { size: number }) => ({ size, destroy() {} }), queue: { writeBuffer } } as unknown as GPUDevice;
  const rows = (first: number, count: number) => ({ words: Uint32Array.from({ length: 10 * count }, (_, i) => i % 10 === 7 ? 0 : first + i), count, stride: 10 });
  const spaces = [space('A1')];
  const lit = new LitCorners(device);
  lit.give(rows(0, 3), spaces);
  expect(valueOf(lit.laid(spaces))).toBeUndefined();
  lit.stand();
  expect(valueOf(lit.laid(spaces))!.count).toBe(3);
  expect([...writeBuffer.mock.calls[0]![2]].slice(6, 10)).toEqual([6, 0, 10, 11]);
  lit.give(rows(100, 6), spaces);
  expect(valueOf(lit.laid(spaces))!.count).toBe(3);
  expect(writeBuffer).toHaveBeenCalledTimes(1);
  lit.stand();
  expect(valueOf(lit.laid(spaces))!.count).toBe(6);
  expect(writeBuffer).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});

it('draws standing corners through the view of their own body when newer bodies stand before it', () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8 });
  const writeBuffer = vi.fn(), device = { createBuffer: ({ size }: { size: number }) => ({ size, destroy() {} }), queue: { writeBuffer } } as unknown as GPUDevice;
  const lit = new LitCorners(device), framesSent = () => [...writeBuffer.mock.lastCall![2]].filter((_, i) => i % 8 === 7);
  lit.give({ words: Uint32Array.from({ length: 24 }, (_, i) => i % 8 === 7 ? 1 : i), count: 3, stride: 8 }, [space('A'), space('A1')]);
  lit.stand();
  expect(valueOf(lit.laid([space('A'), space('A1')]))!.count).toBe(3);
  expect(framesSent()).toEqual([1, 1, 1]);
  const newer = [space('A'), space('A3'), space('A2'), space('A1')];
  expect(valueOf(lit.laid(newer))!.count).toBe(3);
  expect(framesSent()).toEqual([3, 3, 3]);
  expect(lit.viewOf(1, newer)).toBe(3);
  valueOf(lit.laid(newer));
  expect(writeBuffer).toHaveBeenCalledTimes(2);
  expect(valueOf(lit.laid([space('A')])), 'a body that is gone has no water').toMatchObject({ count: 0, lost: 1, gone: ['A1'] });
  vi.unstubAllGlobals();
});

it('lays 699 tiles of water of 700 where the body of one is not in the newest scene, each under its own number', () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8 });
  const writeBuffer = vi.fn(), device = { createBuffer: ({ size }: { size: number }) => ({ size, destroy() {} }), queue: { writeBuffer } } as unknown as GPUDevice;
  const TILES = 700, OLD = 311, lit = new LitCorners(device), words = Uint32Array.from({ length: 24 * TILES }, (_, i) => i % 8 === 7 ? Number(Math.floor(i / 24) === OLD) : 1 + i);
  lit.give({ words, count: 3 * TILES, stride: 8 }, [space('Earth'), space('A1')]);
  lit.stand();
  expect(valueOf(lit.laid([space('Sun'), space('Earth')]))).toMatchObject({ count: 3 * TILES, lost: 1, gone: ['A1'], views: [1] });
  const sent = writeBuffer.mock.lastCall![2] as Uint32Array;
  for (let tile = 0; tile < TILES; tile++) expect([...sent.subarray(24 * tile, 24 * tile + 8)]).toEqual(tile === OLD ? [0, 0, 0, 0, 0, 0, 0, 1] : [...words.subarray(24 * tile, 24 * tile + 7), 1]);
  vi.unstubAllGlobals();
});
