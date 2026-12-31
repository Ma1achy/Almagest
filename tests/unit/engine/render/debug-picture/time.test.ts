import { expect, it, vi } from 'vitest';
import { FlatTime } from '../../../../../src/engine/render/debug-picture/time.gpu';

const MOST = 4096;
vi.stubGlobal('GPUBufferUsage', { QUERY_RESOLVE: 1, COPY_SRC: 2, MAP_READ: 4, COPY_DST: 8 });

it('times more passes than one set of the device may hold', () => {
  const made: number[] = [], resolved: number[][] = [];
  const device = {
    createQuerySet: ({ count }: { count: number }) => { made.push(count); return { count, destroy() {} }; },
    createBuffer: () => ({ destroy() {} }),
  };
  const time = new FlatTime(device as never), passes = 4080;
  time.begin(passes);
  expect(Math.max(...made)).toBeLessThanOrEqual(MOST);
  expect(made.reduce((sum, count) => sum + count, 0)).toBe(2 * passes);
  const places = new Set<string>();
  for (let i = 0; i < passes; i++) {
    const { querySet, beginningOfPassWriteIndex: from, endOfPassWriteIndex: to } = time.forPass(i)!;
    expect(to!).toBeLessThan(querySet.count);
    places.add((i < MOST / 2 ? 0 : 1) + '/' + from);
  }
  expect(places.size).toBe(passes);
  const encoder = { resolveQuerySet: (_: unknown, first: number, count: number, __: unknown, at: number) => resolved.push([first, count, at]), copyBufferToBuffer() {} };
  time.resolve(encoder as never);
  expect(resolved).toEqual([[0, MOST, 0], [0, 2 * passes - MOST, 8 * MOST]]);
  time.begin(10);
  resolved.length = 0;
  time.resolve(encoder as never);
  expect(resolved).toEqual([[0, 20, 0]]);
});
