import { expect, it } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { passingStep } from '../../../../../src/engine/render/crowds/passing.twin';
import { FlatScene, spaceAt } from '../../../../../src/engine/render/debug-picture/scene';
import { ask, choose, make } from '../../../../../src/engine/render/level/choice';
import { LevelPassing, passing } from '../../../../../src/engine/render/level/passing';
import type { Cell, World, WorldLevel } from '../../../../../src/engine/render/level/world';
import { ARRIVES_S, isUnderWay, Passing } from '../../../../../src/engine/run/level/passing';
import { emptyReading, makeTestEye } from './sample';

const FRAME_S = 1 / 60, MOST = FRAME_S / ARRIVES_S + 2 / 255, TOWN = 0xff0000ff, HOUSE = 0xff00ff00;

function town() {
  const frame = universeFrame(), clock = new Passing(50), out = new FlatScene(), passes = new LevelPassing();
  let distanceM = 1e5, shape = '';
  const box = (colour: number, scene: FlatScene, x: number) => { const space = scene.space(frame); scene.triangle(space, [x, 0, 0], [x + 1, 0, 0], [x, 1, 0], colour); scene.line(space, [x, 0, 0], [x + 1, 0, 0], colour); };
  const level = (colour: number, errorM: number, cells: () => readonly Cell[], children: readonly string[]): WorldLevel<Cell> => ({
    here: cells, size: () => ({ distanceM, radiusM: 50, errorM }), children: () => children, flat: ({ address }, _, scene) => { box(colour, scene, address.length); } });
  const levels = passing({ town: level(TOWN, 10, () => [{ address: 'town' }], ['house']), house: level(HOUSE, 0, () => ['a', 'bb'].map(address => ({ address, passKey: address + shape })), []) }, passes);
  const world: World = { roots: ['town'], levels };
  return { clock, out, look(toM: number, { stepS = FRAME_S as number | null, as = '' } = {}) {
    distanceM = toM;
    shape = as;
    const eye = { ...makeTestEye(frame, [0, 0, 0], 0n), passing: stepS === null ? undefined : clock.frame(clock.nowS + stepS) }, reading = emptyReading(eye);
    make(world, reading, choose(world, reading, ask(world, reading, { address: 'root' }, world.roots), { errorPx: 1, budget: 100 }), out);
    const steps = new Map<string, { shown: number; at: readonly boolean[] }>();
    for (let i = 0; i < out.patches.count; i += 3) {
      const word = out.patches.words[i * 8 + 7]!, begins = word >>> 16 & 255, ends = word >>> 24 || 255;
      expect(spaceAt(word)).toBe(0);
      const key = (out.patches.words[i * 8 + 3]! === TOWN ? 'town' : 'house') + '/' + out.patches.floats[i * 8]! + '/' + i;
      steps.set(key, { shown: (ends - begins) / 255, at: Array.from({ length: 255 }, (_, k) => k >= begins && k < ends) });
    }
    expect(out.lines.count / 2).toBe(out.patches.count / 3);
    return { reading, steps, share: (name: string) => Math.max(0, ...[...steps].filter(([key]) => key.startsWith(name)).map(([, { shown }]) => shown)) };
  } };
}

it('passes a town into its houses and back by no more than a frame of the arrival, and leaves no pixel to neither', () => {
  const { look, clock } = town();
  for (let i = 0; i < 60; i++) look(1e5);
  expect(look(1e5).reading.late).toEqual([]);
  let town0 = look(1e5).share('town'), house0 = 0, both = 0;
  expect(town0).toBe(1);
  expect(isUnderWay(clock)).toBe(false);
  let asked = 0;
  for (let i = 0; i < 140; i++) {
    const { steps, share } = look(i < 15 || i > 70 && i < 100 ? 100 : 1e5), one = [...steps].filter(([key]) => key.startsWith('town')), other = [...steps].filter(([key]) => key.startsWith('house/1/'));
    expect(Math.abs(share('town') - town0), `frame ${i}`).toBeLessThanOrEqual(MOST);
    expect(Math.abs(share('house') - house0), `frame ${i}`).toBeLessThanOrEqual(MOST);
    both += Number(one.length > 0 && other.length > 0);
    asked += Number(isUnderWay(clock));
    if (![0, 1].includes(share('town')) || ![0, 1].includes(share('house'))) expect(isUnderWay(clock), `frame ${i}`).toBe(true);
    for (let k = 0; k < passingStep(1); k++) expect([...one, ...other].some(([, { at }]) => at[k]), `frame ${i}, step ${k}`).toBe(true);
    town0 = share('town');
    house0 = share('house');
  }
  expect(both).toBeGreaterThan(30);
  expect(asked).toBeGreaterThan(30);
  expect(isUnderWay(clock)).toBe(false);
});

it('passes a house into its finer mesh under the same address', () => {
  const { look } = town();
  for (let i = 0; i < 60; i++) look(100);
  expect([...look(100).steps.keys()].length).toBe(2);
  const { steps } = look(100, { as: '/fine' });
  expect(steps.size).toBe(4);
  expect([...steps.values()].reduce((sum, { shown }) => sum + shown, 0)).toBeCloseTo(2, 1);
});

it('draws the levels whole when no time is given', () => {
  const { look } = town();
  expect(look(1e5, { stepS: null }).share('town')).toBe(1);
  expect(look(100, { stepS: null }).steps.size).toBe(2);
});
