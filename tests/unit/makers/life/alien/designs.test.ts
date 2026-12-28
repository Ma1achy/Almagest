import { expect, it } from 'vitest';
import population from '../../../../../src/makers/life/alien/town-plans/records.json';
import studio from '../../../../../src/makers/life/alien/cultures/records.json';
import technology from '../../../../../src/makers/life/alien/machines/records.json';
import { other } from '../../../../../src/makers/life/alien/town-plans/population';
import { people } from '../../../../../src/makers/life/alien/cultures/people';
import { thing, things } from '../../../../../src/makers/life/alien/machines/thing';

it.each([
  ['people', other, 'latch'],
  ['studio people', people, 'airing'],
  ['thing', thing, 'asked-clay'],
] as const)('looks up only named %s and keeps the original intact', (kind, read, name) => {
  for (const id of ['absent', 'constructor']) {
    expect(() => read(id)).toThrow(`Broken promise: no ${kind} ${id}`);
  }
  const first = read(name);
  first.id = 'changed';
  expect(read(name).id).toBe(name);
});

it('keeps every design as recorded, including people without a look', () => {
  for (const [id, record] of Object.entries(population)) expect(other(id)).toStrictEqual(record);
  for (const [id, record] of Object.entries(studio)) expect(people(id)).toStrictEqual(record);
  for (const [id, record] of Object.entries(technology)) expect(thing(id)).toStrictEqual(record);
});

it('lists every technology once and isolates edits to a listed part from the named record', () => {
  const listed = things();
  expect(listed.map(t => t.id).sort()).toEqual(Object.keys(technology).sort());
  const first = listed[0]!;
  const part = Object.keys(first.parts)[0]!;
  first.parts[part]!.stuff = 'changed';
  expect(thing(first.id).parts[part]?.stuff).not.toBe('changed');
});
