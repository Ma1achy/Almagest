import { expect, it } from 'vitest';
import { record } from '../../../../src/core/tape/record.dev';
import { tape } from '../../../../src/core/tape/writer';
import { stream } from '../../../../src/core/stream/index';
import { againOf, faultsOf, firstParting } from '../../../../src/ui/universe/making-faults.dev';
import { make } from '../../../../src/ui/universe/making.dev';
import { readRows } from '../../../../src/ui/agent/frames/values.dev';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';

it('marks a buffer row that holds no number, one out of range and one past the count', () => {
  const scene = new FlatScene();
  scene.mark(0, 1, 2, 3, 0xffffffff, 2);
  scene.mark(0, NaN, 2, 3, 0xffffffff, -1);
  scene.mark(5, 1, 2, 3, 0xffffffff, 2);
  const rows = readRows(scene.marks.words, 'Mark', 12, 0, 4, 3, 1) as { row: number; marks?: string[] }[];
  expect(rows[0]!.marks).toBeUndefined();
  expect(rows[1]!.marks).toEqual(expect.arrayContaining(['point.high[0] is NaN', 'sizePx below zero']));
  expect(rows[2]!.marks).toContain('frame past the spaces');
  expect(rows[3]!.marks).toContain('past the count');
});

it('names a maker that takes its chance from outside the seed or twice from one place', () => {
  const faulty = () => {
    tape?.step('shape', {}, { a: Math.random() });
    const b = stream(7, 'planted.twice'), c = stream(7, 'planted.twice');
    tape?.step('colour', {}, { b, c });
  };
  const first = record(faulty).steps, second = record(faulty).steps;
  expect(againOf(first)).toEqual([{ step: 'colour', stream: 'planted.twice', address: '7:0' }]);
  expect(firstParting(first, second)).toMatchObject({ step: 'shape', what: 'output', path: 'a' });
});

it('finds a number that is none in a step', () => {
  const { steps } = record(() => { tape?.step('wear', {}, { height: new Float32Array([1, NaN]) }); });
  expect(faultsOf(steps)).toEqual([{ step: 'wear', fault: 'not a number at height.1' }]);
});

it('names the first step that depends on the order of making', () => {
  let made = 0;
  const faulty = () => {
    tape?.step('first', {}, { n: 1 });
    tape?.step('second', {}, { n: made++ });
    tape?.step('third', {}, { n: made });
  };
  expect(firstParting(record(faulty).steps, record(faulty).steps)).toMatchObject({ index: 1, step: 'second', what: 'output', path: 'n', a: 0, b: 1 });
});

it('changes one draw of a stream and finds the step where the two part', () => {
  const same = make('system:42').steps, again = make('system:42').steps, changed = make('system:42', 'draw:system.stars#1=0.99').steps;
  expect(firstParting(same, again)).toBeNull();
  expect(firstParting(same, changed)).toMatchObject({ index: 0, step: 'stars' });
});

it('records nothing and hands over the same system when the recorder is off', () => {
  expect(tape).toBeUndefined();
  expect(make('system:42').made).toEqual(make('system:42').made);
  expect(tape).toBeUndefined();
});

it('walks a living patch stage by stage: plates, wear, water', () => {
  const names = make('ground:3/B6/0/5/8/8').steps.map(s => s.name);
  expect(names).toEqual(expect.arrayContaining(['stars', 'planets of B', 'globe: plates and shore', 'plates', 'wear: ranges, hills and coast', 'water: rivers and lakes', 'biome at the middle', 'material at the middle']));
  expect(names.indexOf('plates')).toBeLessThan(names.indexOf('water: rivers and lakes'));
});

it('walks a grown plant', () => {
  const run = make('plant:oak/5');
  expect(run.steps.map(s => s.name)).toEqual(expect.arrayContaining(['size', 'axes', 'view: axes up to order 0']));
});

it('refuses an invalid galaxy key before consulting the catalogue', () => {
  expect(() => make('galaxy:9/4294967296/0/0/0')).toThrow('Choose a galaxy in the catalogue');
});
