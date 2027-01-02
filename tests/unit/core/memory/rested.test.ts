import { expect, it, vi } from 'vitest';
import { rest } from '../../../../src/core/memory/rested';

const turn = (held: Map<string, { used: boolean; size?: number }>, ...names: string[]) => { for (const name of names) held.set(name, Object.assign(held.get(name) ?? { used: true }, { used: true })); };

it('keeps what rests while there is room, and lets the longest rested go first', () => {
  const held = new Map<string, { used: boolean }>(), drop = vi.fn(), frame = (...names: string[]) => { rest(held, { most: 2, drop }); turn(held, ...names); };
  frame('a', 'b', 'c'); frame('b', 'c'); frame('c'); frame('c');
  expect([...held.keys()].sort()).toEqual(['a', 'b', 'c']);
  frame('b', 'd'); frame('b'); frame(); frame();
  expect(drop.mock.calls.map(([, name]) => name)).toEqual(['a', 'c']);
  expect(held.has('d')).toBe(true);
});

it('never counts what is in use, and weighs the rest', () => {
  const held = new Map<string, { used: boolean; size: number }>([['wide', { used: true, size: 90 }], ['old', { used: false, size: 6 }], ['new', { used: false, size: 5 }]]);
  rest(held, { most: 10, sizeOf: ({ size }) => size });
  expect([...held.keys()]).toEqual(['new', 'wide']);
});
