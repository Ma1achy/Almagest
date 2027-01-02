import { expect, it } from 'vitest';
import { onThePage, thisIsThePage } from '../../../../src/core/workers/page-thread';
import { pastSoon } from '../../../../src/session/ages/past';
import { catalogueWork } from '../../../../src/session/workers/catalogue-work';
import type { PastAsk } from '../../../../src/session/workers/catalogue-plan';
import { lifeOfSystem, SystemLife } from '../../../../src/universe/ages/system';
import { systemAt } from '../../../../src/universe/births/face';
import type { Spec } from '../../../../src/universe/systems/record';

const made = () => onThePage().filter(({ what }) => what.endsWith('of a system')).map(({ what, times }) => `${times} ${what}`).sort();

it.each<[string, Spec]>([
  ['one star', { seed: 7, mass: 1, age: 4.6, metals: 0, stars: 1 }],
  ['a pair', { seed: 11, mass: 1.1, age: 3, metals: .1, stars: 2 }],
  ['a star that explodes', { seed: 5, mass: 12, age: .012, metals: 0, stars: 1 }],
  ['a young star', { seed: 23, mass: 1, age: 2e-3, metals: 0, stars: 1 }],
  ['a dead star', { seed: 31, mass: 2, age: 6, metals: 0, stars: 1, dead: 2 }],
])('tells the past of %s to another thread to the last bit', (_, spec) => {
  const life = new SystemLife(spec), told = new SystemLife(spec, structuredClone(life.past));
  expect(told.changes).toEqual(life.changes);
  for (const gyr of [-.0004, .001, .5 * spec.age, spec.age, spec.age + 1, spec.age + 7]) expect(told.at(life.momentOf(gyr))).toEqual(life.at(life.momentOf(gyr)));
});

it('asks one hand for the past of a star, and makes neither it nor its system again for whoever reads them', async () => {
  const spec: Spec = { seed: 41, mass: .9, age: 5, metals: 0, stars: 1 }, asked: string[] = [];
  const past = structuredClone(new SystemLife(spec).past);
  const jobs = { request: (_: object, job: string) => { asked.push(job); return Promise.resolve(past); } } as unknown as Parameters<typeof pastSoon>[0];
  thisIsThePage();
  for (let n = 0; n < 2; n++) expect((await pastSoon(jobs, { spec })).ok).toBe(true);
  const { today } = lifeOfSystem(spec);
  expect(lifeOfSystem(today.spec).today).toBe(today);
  expect(systemAt(today.spec, 0n).ok).toBe(true);
  expect(asked).toEqual(['past']);
  expect(made()).toEqual([]);
  const other: PastAsk = { spec: { ...spec, seed: 42 } };
  catalogueWork.jobs.past.run(other);
  catalogueWork.jobs.past.run(other);
  expect(made()).toEqual(['1 ages of a system', '1 births of a system']);
  expect(catalogueWork.jobs.past.tells(other, past)).toMatchObject({ topic: 'past of a system', name: JSON.stringify(other.spec) });
});
