import { expect, it } from 'vitest';
import { lackingOf, type Seen } from '../../../../../src/engine/render/things/state';
import type { SolidItem } from '../../../../../src/engine/render/things/scene';

const item = (key: string, frame = 'world') => ({ key, frame }) as SolidItem;
const oak = item('oak'), herb = item('herb'), items = new Map([['oak', oak], ['herb', herb]]);
const space = (id: string, cell = [0, 0, 0]) => ({ frame: { id }, cell }) as unknown as NonNullable<Seen['spaces']>[number];
const whole: Seen = { items, ready: [oak, herb], spaces: [space('world')], sky: new Map([['world', 1]]) };

it('tells apart each cause that can empty the crowd by itself', () => {
  expect(lackingOf(whole)).toEqual([]);
  const row = (what: string, count = 2) => [{ what, count, of: 2, frames: ['world'] }];
  expect(lackingOf({ ...whole, items: new Map() })).toEqual([{ what: 'items', count: 0, of: 0, frames: [] }]);
  expect(lackingOf({ ...whole, ready: [oak] })).toEqual(row('rows', 1));
  expect(lackingOf({ ...whole, spaces: [space('sky')] })).toEqual(row('space'));
  expect(lackingOf({ ...whole, spaces: [space('world', [1, 0, 0])] })).toEqual(row('near space'));
  expect(lackingOf({ ...whole, sky: new Map() })).toEqual(row('daylight'));
});
it('takes a row for there when the same thing was sent again', () => {
  expect(lackingOf({ ...whole, ready: [{ ...oak }, { ...herb }] })).toEqual([]);
});
