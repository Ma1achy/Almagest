import { expect, it } from 'vitest';
import { Memory } from '../../../../../src/engine/run/memory/usage';

it('keeps the costly leaf over a newer cheap one, then lets an old guess decay', () => {
  let now = 0;
  const memory = new Memory(100, 1000, () => now);
  const put = (key: string, ms: number) => memory.put(key, new Uint8Array(38), { ms });
  put('a', 12);
  put('b', 1);
  put('c', 5);
  expect(memory.get('b')).toBeUndefined();
  expect(memory.get('a')).toBeDefined();
  now = 1001;
  memory.trim();
  expect(memory.bytes).toBe(0);
});

it('protects parents, screen pins and the coarse floor while capping speculation', () => {
  const memory = new Memory(100, 1000, () => 0);
  const put = (key: string, ms: number, spec = {}) => memory.put(key, new Uint8Array(18), { ms, ...spec });
  put('a', 1, { coarse: true });
  put('b', 2);
  put('c', 2, { parent: 'b', pinned: true });
  put('d', 3);
  put('e', 4, { chance: .4 });
  put('f', 6, { chance: .4 });
  expect(memory.get('e')).toBeUndefined();
  expect(memory.usage()).toMatchObject({ bytes: 100, pinnedBytes: 40, coarseBytes: 20, guessedBytes: 20 });
  expect(memory.get('f')).toBeDefined();
  expect(memory.usage().guessedBytes).toBe(0);
  put('g', 9);
  expect(memory.get('d')).toBeUndefined();
  memory.pressure();
  expect(memory.get('a')).toBeDefined();
  expect(memory.get('b')).toBeDefined();
  expect(memory.get('c')).toBeDefined();
  memory.pin('c', false);
  memory.trim();
  expect(memory.bytes).toBeLessThanOrEqual(50);
});

it('charges cost per byte and promotes a guess only on use', () => {
  const memory = new Memory(100, 1000, () => 0);
  memory.put('x', new Uint8Array(78), { ms: 4 });
  memory.put('y', new Uint8Array(18), { ms: 3 });
  memory.put('z', new Uint8Array(18), { ms: 6, chance: .6 });
  expect(memory.get('x')).toBeUndefined();
  expect(memory.get('z', false)).toBeDefined();
  expect(memory.usage().guessedBytes).toBe(20);
});

it('does not hold on to a guessed parent as a guess once its child is pinned', () => {
  const memory = new Memory(100, 1000, () => 0);
  memory.put('p', new Uint8Array(18), { chance: .4, coarse: true });
  memory.put('c', new Uint8Array(18), { parent: 'p', pinned: true });
  memory.put('x', new Uint8Array(18), { chance: .6 });
  memory.background();
  expect(memory.usage()).toMatchObject({ pinnedBytes: 40, bytes: 40, guessedBytes: 0 });
});

it('counts a return once when a retained assembly is pinned again', () => {
  const memory = new Memory(100, 1000, () => 0);
  const ground = new Uint8Array(36);
  memory.put('a', ground, { pinned: true });
  memory.pin('a', false);
  memory.put('a', ground, { pinned: true });
  memory.put('a', ground, { pinned: true });
  expect(memory.usage().returns).toBe(1);
});

it('promotes every ancestor on first use and trims to pins and the coarse floor on pressure', () => {
  const memory = new Memory(400, 1000, () => 0);
  memory.put('a', new Uint8Array(18), { coarse: true, chance: .6 });
  memory.put('b', new Uint8Array(18), { parent: 'a', chance: .6 });
  memory.put('c', new Uint8Array(18), { parent: 'b', chance: .6 });
  memory.pin('c', true);
  expect(memory.usage()).toMatchObject({ pinnedBytes: 60, guessedBytes: 0 });
  memory.put('d', new Uint8Array(18));
  memory.pressure();
  expect(memory.usage()).toMatchObject({ limitBytes: 200, bytes: 60 });
});

it('promotes a parent that finishes after its visible child', () => {
  const memory = new Memory(400, 1000, () => 0);
  memory.put('child', new Uint8Array(16), { parent: 'parent', pinned: true });
  memory.put('parent', new Uint8Array(16), { chance: .6 });
  expect(memory.usage().guessedBytes).toBe(0);
});

it('forgets unvisited guesses on the next frame without expiring the coarse floor or protected leaves', async () => {
  const { Jobs } = await import('../../../../../src/engine/run/jobs/queue');
  let ms = 0;
  const memory = new Memory(400, 1000, () => ms);
  const jobs = new Jobs({ size: 2, run: async () => ({}), stop() {} }, undefined, undefined, memory);
  memory.put('a', new Uint8Array(18), { coarse: true });
  memory.put('b', new Uint8Array(18), { chance: .4 });
  memory.put('c', new Uint8Array(18), { pinned: true });
  ms = 1001;
  jobs.stamp(ms);
  expect(memory.usage()).toMatchObject({ bytes: 40, pinnedBytes: 20, guessedBytes: 0 });
  expect(memory.get('a')).toBeDefined();
  jobs.stop();
});
