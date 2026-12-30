import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { buildCivilisationFromRecord, deriveWorldPeople, momentAtElapsedYears } from '../../../../../src/makers/built/settlements';
import { ruinOf } from '../../../../../src/makers/built/settlements/ruin';
import plug from '../../../../../src/makers/built/settlements/plug';
import type { PlaceAsked, Take } from '../../../../../src/universe/address/faces';
import { NONE } from '../../../../../src/universe/common';
import { EARTH } from './civilisation-worlds';
import { plainGround } from './settlement-ground';

const people = deriveWorldPeople(EARTH, { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!;
const fall = { years: 1500, cause: 'the river dried' };
const record = { ...people, fall };
const options = { surfaceFactory: () => plainGround(), regionCount: 1, gridSize: 32, maxSitesPerRegion: 4 };
const worldAt = (years: number, populationScale = 1) =>
  buildCivilisationFromRecord(record, momentAtElapsedYears(0n, years), { populationScale }, options);

it('records the last occupied site as the same place at each later date', () => {
  const before = worldAt(fall.years - 1);
  const living = before.regions[0]!.settlements.sites.find(site => site.populationCount > 0)!;
  for (const yearsAfter of [1, 100, 1000, 100_000_000]) {
    const world = worldAt(fall.years + yearsAfter);
    const result = world.regions[0]!.settlements;
    expect(result.sites).toHaveLength(0);
    expect(result.ruins.find(ruin => ruin.address === living.address)).toMatchObject({
      centre: living.centre, abandonedYear: fall.years, populationAtAbandonment: expect.any(Number),
      formerSite: { address: living.address, centre: living.centre },
    });
    expect(ruinOf(world, living.address)).toMatchObject({
      yearsAbandoned: yearsAfter, formerTown: { residents: expect.any(Number) },
      remainingBuildings: { kind: 'part-not-in-yet' }, why: expect.stringContaining(fall.cause),
    });
  }
});

it('leaves no ruins when the claimed sites had no residents before the fall', () => {
  expect(worldAt(fall.years + 1, 0).regions[0]!.settlements.ruins).toEqual([]);
});

it('reads ruin materials and losses from the building face and preserves missing readings', async () => {
  const ruins = worldAt(fall.years + 100);
  const site = ruins.regions[0]!.settlements.ruins[0]!;
  const askedBuildings: PlaceAsked[] = [];
  const decay = { design: 'surveyed design', wallStuff: 'limestone', wet: 0.4, repairShare: 0.1,
    fallenStones: 24, regrowth: succeeded({ coverShare: 0.7, heightM: 0.2, producers: [] }),
    losses: { cover: 1, timber: 0.9, floor: 0.6 } };
  const missing = { kind: 'part-not-in-yet', what: 'timber weathering' } as const;
  const take = (async (face: string) => succeeded(face === 'peoples'
    ? { of: async () => succeeded({ people: record, world: async () => succeeded(ruins) }) }
    : { of: async (where: PlaceAsked) => {
      askedBuildings.push(where);
      return askedBuildings.length === 1 ? succeeded(decay) : failed(missing);
    } })) as Take;
  const moment = ruins.snapshot.moment;
  const answer = await plug.verbs[0]!.answer({ address: EARTH.bodyAddress, args: ['remains', site.address],
    flags: { many: '2' }, seed: 1, how: NONE, moment, take });
  expect(askedBuildings).toHaveLength(2);
  for (const where of askedBuildings) {
    expect(where).toMatchObject({ address: expect.stringContaining(site.address), moment });
  }
  expect(answer).toMatchObject({ ok: true, value: {
    yearsAbandoned: 100, buildings: [{ address: askedBuildings[0]!.address, ...decay },
      { address: askedBuildings[1]!.address, reason: missing }],
    strata: { kind: 'part-not-in-yet' },
  } });
});
