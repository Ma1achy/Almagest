import { expect, it } from 'vitest';
import { BoundedMap, putBounded } from '../../../../src/core/memory/cache';

it('evicts least-recently-used entries beyond the count limit', () => {
  const evicted: string[] = [];
  const cache = new BoundedMap<string, number>(2, { onEvict: (_v, k) => evicted.push(k) });
  cache.set('a', 1);
  cache.set('b', 2);
  expect(cache.get('a')).toBe(1);
  cache.set('c', 3);
  expect(evicted).toEqual(['b']);
  expect([...cache.keys()]).toEqual(['a', 'c']);
  expect(cache.getOrMake('c', () => 99)).toBe(3);
  expect(cache.getOrMake('d', () => 4)).toBe(4);
  expect([...cache.keys()]).toEqual(['c', 'd']);
});

it('tracks and enforces a byte budget', () => {
  const cache = new BoundedMap<string, Uint8Array>(Infinity, {
    maxBytes: 10,
    sizeOf: (v) => v.byteLength,
  });
  cache.set('a', new Uint8Array(6));
  cache.set('b', new Uint8Array(4));
  expect(cache.bytes).toBe(10);
  cache.set('c', new Uint8Array(5));
  expect(cache.has('a')).toBe(false);
  expect(cache.bytes).toBe(9);
  cache.delete('b');
  expect(cache.bytes).toBe(5);
});

it('bounds an external Map via putBounded', () => {
  const map = new Map<string, number>();
  putBounded(map, 'a', 1, 2);
  putBounded(map, 'b', 2, 2);
  putBounded(map, 'c', 3, 2);
  expect([...map.keys()]).toEqual(['b', 'c']);
});
