import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { worldLife } from '../../../../../src/makers/life/biospheres';
import { toolOrigins } from '../../../../../src/makers/life/biospheres/tools';
import { momentFromDeltaGyr } from '../../../../../src/universe/time/now';
import { doorOf, EARTH, value } from './kit';

it('needs food, surviving teachers, a grip and generations after complex life', () => {
  const world = { ...EARTH, ageGyr: 6 };
  const life = worldLife(world, doorOf(world, () => 30), 8);
  const spot = { direction: [1, 0, 0] as [number, number, number], cellM: 5000 };
  const web = value(life.webAt(spot.direction, 0n));
  const since = momentFromDeltaGyr(-1);
  const read = (species = web.species, moment = 0n) => value(toolOrigins(world.ageGyr, since, moment, [spot],
    () => succeeded({ ...web, species })));
  const first = read()[0]!;
  expect(first).toBeDefined();
  expect(first.since).toBeGreaterThan(since);
  expect(first.evidence!.generations).toBeGreaterThan(0);
  const animal = web.species.find(a => a.record.id === first.speciesId)!;
  expect(read([animal], first.since - 1n)).toEqual([]);
  expect(read([animal], first.since)).toEqual([first]);
  expect(read([{ ...animal, groupSize: 1 }])).toEqual([]);
  expect(read([{ ...animal, eatsGM2Yr: 0 }])).toEqual([]);
  expect(read([{ ...animal, eatenGM2Yr: animal.growsGM2Yr }])).toEqual([]);
  expect(read([{ ...animal, record: { ...animal.record, parts: [] } }])).toEqual([]);
  const crop = animal.record.parts.map(part => ({ ...part, tags: [] }));
  expect(read([{ ...animal, record: { ...animal.record, parts: crop } }])).toEqual([]);
  const gap = failed({ kind: 'part-not-in-yet', what: 'measured food web' } as const);
  expect(toolOrigins(world.ageGyr, since, 0n, [spot], () => gap)).toEqual(gap);
});
