import { expect, expectTypeOf, it } from 'vitest';
import type { Shape } from '../../../../../../src/makers/built/towns/architecture/buildings/shape';
import records from '../../../../../../src/makers/built/towns/architecture/records.json';
import { PLAIN, over, way, ways, type RoofRule } from '../../../../../../src/makers/built/towns/architecture/way';

it('keeps architectural records in filename order with their original roof shapes', () => {
  expectTypeOf<RoofRule['shape']>().toEqualTypeOf<Shape | null>();
  const ordered = Object.keys(records).sort();
  expect(Object.keys(ways())).toEqual(ordered.map(file => file.replace(/\.json$/, '')));
  for (const record of Object.values(records)) {
    expect(way(record.id)).toStrictEqual(over(PLAIN, record));
  }
});

it.each(['absent', 'constructor'])('refuses an unrecorded building style named %s', name => {
  expect(() => way(name)).toThrow(`Broken promise: no way ${name}`);
});
