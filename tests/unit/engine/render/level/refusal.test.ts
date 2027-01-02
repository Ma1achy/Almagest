import { expect, it } from 'vitest';
import { ask, choose, make } from '../../../../../src/engine/render/level/choice';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { emptyReading, makeTestEye } from './sample';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import type { World } from '../../../../../src/engine/render/level/world';

it.each([false, true])('keeps the parent when a child repeats it, using slots %s', slots => {
  const parent = { address: 'home', ...slots && { slot: 1 } };
  const world: World = { roots: ['missing', 'land'], levels: {
    land: {
      here: () => [{ address: 'invalid' }, parent],
      size: cell => ({ distanceM: 1, radiusM: 1, errorM: cell === parent ? 2 : -1 }),
      children: () => ['land'], flat: () => {},
    },
  } };
  const reading = emptyReading({ ...makeTestEye(universeFrame(), [0, 0, 0], 0n), focalPx: 1 });
  const roots = ask(world, reading, parent, world.roots);
  const chosen = choose(world, reading, roots, { budget: 2, errorPx: 1 });
  make(world, reading, chosen, new FlatScene());
  expect(reading.choices.map(c => c.address)).toEqual(['home']);
  expect(reading.faults).toContain('missing home — Register this level');
  expect(reading.faults).toContain('land invalid — Supply non-negative distances in metres');
  expect(reading.faults).toContain('land home — A child returned to its parent');
});

it('leaves a level out with all that stands on it, keeps the parent that it would have refined, and finds no fault in a level that this view does not hold', () => {
  const chosen = (without?: string[]) => {
    const level = (children: string[], attached: string[], errorM: number) => ({
      here: (cell: { address: string }) => [{ address: cell.address + '>' }],
      size: () => ({ distanceM: 1, radiusM: 2, errorM }), children: () => children, attached: () => attached, flat: () => {},
    });
    const world: World = { roots: ['ball'], without, levels: { ball: level(['ground'], [], 2), ground: level([], ['water'], 0), water: level([], [], 0) } };
    const reading = emptyReading({ ...makeTestEye(universeFrame(), [0, 0, 0], 0n), focalPx: 1 });
    choose(world, reading, ask(world, reading, { address: '' }, world.roots), { budget: 9, errorPx: 1 });
    return { ...reading.chosen, faults: reading.faults };
  };
  expect(chosen()).toEqual({ ground: 1, water: 1, faults: [] });
  expect(chosen(['water'])).toEqual({ ground: 1, faults: [] });
  expect(chosen(['ground'])).toEqual({ ball: 1, faults: [] });
  // source: ui/agent/more.dev.ts without, which tells whoever asked that there is nothing of it here
  expect(chosen(['sky'])).toEqual({ ground: 1, water: 1, faults: [] });
});

it.each([0, 1])('breaks equal infinite projections by address (error in metres: %s)', errorM => {
  const address = (ids: string[]) => {
    const world: World = { roots: ['land'], levels: { land: {
      here: () => ids.map(address => ({ address })),
      size: () => ({ distanceM: 0, radiusM: 1, errorM }),
      children: () => [], flat: () => {},
    } } };
    const reading = emptyReading({ ...makeTestEye(universeFrame(), [0, 0, 0], 0n), focalPx: 1 });
    const roots = ask(world, reading, { address: 'root' }, world.roots);
    const chosen = choose(world, reading, roots, { budget: 1, errorPx: 1 });
    make(world, reading, chosen, new FlatScene());
    return reading.choices.map(choice => choice.address);
  };
  expect(address(['a', 'b'])).toEqual(['a']);
  expect(address(['b', 'a'])).toEqual(['a']);
});

it('keeps the light from a stand-in and asks the parent for attachments once', () => {
  const parent = { address: 'cell', slot: 1 };
  const light = { address: 'cell/marks', slot: 1, standIn: true } as const;
  const world: World = { roots: ['web'], levels: {
    web: {
      here: cell => [cell === parent ? light : parent],
      size: cell => ({ distanceM: 1, radiusM: 2, errorM: cell === parent ? 2 : 0 }),
      children: () => ['web'], attached: () => ['gas'], flat: () => {},
    },
    gas: {
      here: cell => [{ address: cell.address + '/gas' }],
      size: () => ({ distanceM: 1, radiusM: 1, errorM: 0 }),
      children: () => [], flat: () => {},
    },
  } };
  const reading = emptyReading({ ...makeTestEye(universeFrame(), [0, 0, 0], 0n), focalPx: 1 });
  const roots = ask(world, reading, { address: 'root' }, world.roots);
  make(world, reading, choose(world, reading, roots, { budget: 2, errorPx: 1 }), new FlatScene());
  expect(reading.choices.map(choice => choice.address).sort()).toEqual(['cell/gas', light.address]);
  expect(reading.faults).toEqual([]);
});

it('collects standing things after every habitat regardless of plug order', () => {
  const order: string[] = [];
  const level = (address: string) => ({
    here: () => [{ address }], size: () => ({ distanceM: 1, radiusM: 1, errorM: 0 }),
    children: () => [], flat: () => { order.push(address); },
  });
  const world: World = { roots: ['things', 'reef'], levels: {
    things: { ...level('things'), gathersStanding: true }, reef: level('reef'),
  } };
  const reading = emptyReading({ ...makeTestEye(universeFrame(), [0, 0, 0], 0n), focalPx: 1 });
  const roots = ask(world, reading, { address: 'root' }, world.roots);
  make(world, reading, choose(world, reading, roots, { budget: 2, errorPx: 1 }), new FlatScene());
  expect(order).toEqual(['reef', 'things']);
});

it.each(['here', 'size', 'children', 'attached', 'flat', 'keep', 'picturePage'])('loses one kind and draws every other when that kind throws in %s', where => {
  const drawn: string[] = [], breaks = (name: string) => { if (name === where) throw Error('planted in ' + name); };
  const cell = (address: string, broken: boolean) => ({ address, ...broken && { picturePage: () => { breaks('picturePage'); return undefined; } } });
  const level = (id: string, children: string[], broken = false) => {
    const may = (name: string) => { if (broken) breaks(name); };
    return {
      here: () => { may('here'); return [cell(id, broken)]; },
      size: () => { may('size'); return { distanceM: 1, radiusM: 2, errorM: children.length ? 2 : 0 }; },
      children: () => { may('children'); return []; }, attached: () => { may('attached'); return children; },
      keep: () => may('keep'), flat: () => { may('flat'); drawn.push(id); },
    };
  };
  const world: World = { roots: ['meadow', 'sky'], levels: {
    meadow: level('meadow', ['cells', 'grass']), grass: level('grass', []), sky: level('sky', []), cells: level('cells', ['grass'], true) } };
  const reading = { ...emptyReading({ ...makeTestEye(universeFrame(), [0, 0, 0], 0n), focalPx: 1 }), made: [] };
  const chosen = choose(world, reading, ask(world, reading, { address: 'eye' }, world.roots), { budget: 20, errorPx: 1 });
  make(world, reading, chosen, new FlatScene());
  expect(drawn).toEqual(expect.arrayContaining(['meadow', 'grass', 'sky']));
  expect(reading.faults.length).toBeGreaterThan(0);
  for (const told of reading.faults) expect(told).toMatch(/^cells .*planted in /);
});
