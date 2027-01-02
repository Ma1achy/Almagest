import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { openMinds } from '../../../../../src/engine/simulate/minds/face';
import { readInventory } from '../../../../../src/engine/simulate/minds/inventory-verb';
import type { Ground } from '../../../../../src/kinds/land/planet/land/ground/gives';
import type { Life } from '../../../../../src/makers/life/biospheres/gives';
import { animalInventory, memberAddress, type AnimalPopulation } from '../../../../../src/makers/life/minds/inventory';
import type { VerbAsk } from '../../../../../src/session/plug/contract';
import type { Face, PlaceAsked, Spot, Take } from '../../../../../src/universe/address/faces';
import { standIns } from '../../../names/stand-in';
import { placeParts } from '../../../../../src/universe/address/place-key';
import { YEAR_STEPS } from '../../../../../src/universe/time/clock';

const address = '10/252/234/254/0>14/0/0/0/16>B3';
const speciesId = 'base:earth:fauna:steppe-horse';
const population = {
  speciesId, name: 'steppe horse', expectedCount: 8, count: 8, groupCount: 3, groupSize: 3, massKg: 380,
  foods: [], shelterIds: [], homeRangeM2: 800_000,
} as unknown as AnimalPopulation;
const spot: Spot = { direction: [0.866025403784, 0.5, 0], cellM: 40 };

function faces(rows = [population]) {
  const takes: { spot: Spot; areaM2: number }[] = [];
  const groundFace: Face<Ground> = {
    of: async () => succeeded({ radiusM: 6_400_000, at: () => failed({ kind: 'part-not-in-yet', what: 'unused ground' }) }),
  };
  const lifeFace: Face<Life> = {
    of: async ({ moment }: Pick<VerbAsk, 'moment'>) => succeeded({
      web: () => failed({ kind: 'part-not-in-yet', what: 'unused web' }),
      fuels: () => failed({ kind: 'part-not-in-yet', what: 'unused fuels' }),
      numbers(at: Spot, areaM2: number) {
        takes.push({ spot: at, areaM2 });
        return succeeded({ moment, areaM2, populations: rows });
      },
    }),
  };
  const take: Take = standIns({
    ground: groundFace,
    life: lifeFace,
    minds: { of: (asked: PlaceAsked) => openMinds(take, { seed: 1, how: {} as never }).of(asked) },
  }, face => {
    expect(face).toBe('minds');
    return { kind: 'not-in-yet', face, asker: 'test' };
  });
  return { take, takes };
}

it('addresses every member once from a census independent of the requested picture scale', async () => {
  const { take, takes } = faces();
  for (const moment of [0n, YEAR_STEPS, 0n]) {
    const minds = await openMinds(take, { seed: 1, how: {} as never }).of({ address, moment });
    if (!minds.ok || !minds.value.inventory) expect.fail('Expected an inventory from the minds face.');
    const wide = await minds.value.inventory(spot);
    const near = await minds.value.inventory({ ...spot, cellM: 0.1 });
    expect(near).toEqual(wide.ok ? { ...wide, value: {
      ...wide.value,
      groups: wide.value.groups.map(group => ({ ...group, memberAddress: expect.any(Function) })),
    } } : wide);
    if (!wide.ok) expect.fail(JSON.stringify(wide.error));
    const { groups, count, tile } = wide.value;
    expect(count).toBe(8);
    expect(groups.map(group => group.count)).toEqual([3, 3, 2]);
    const members = groups.flatMap(group => Array.from({ length: group.count }, (_, slot) => group.memberAddress(slot)));
    expect(new Set(members).size).toBe(count);
    expect(members.map(placeParts)).toEqual(members.map(() => ({
      ok: true, value: { galaxy: '10/252/234/254/0', star: [14, 0, 0, 0, 16], body: 'B3', ground: tile,
        thing: expect.stringMatching(/^animal\//) },
    })));
    const explained = await readInventory({ args: ['why', members[0]!], take, moment, flags: {}, address });
    expect(explained).toMatchObject({ ok: true, value: { address: members[0], species: speciesId, group: groups[0]!.address, slot: 0 } });
  }
  expect(takes).toHaveLength(9);
  expect(takes.every(call => JSON.stringify(call) === JSON.stringify(takes[0]))).toBe(true);
});

it('reports a census with more groups than animals', async () => {
  const { take } = faces([{ ...population, count: 3, groupCount: 4 }]);
  const minds = await openMinds(take, { seed: 1, how: {} as never }).of({ address, moment: 0n });
  if (!minds.ok || !minds.value.inventory) expect.fail('Expected an inventory from the minds face.');
  expect(await minds.value.inventory(spot)).toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'animal census groups' } });
});

it('counts a tile of more groups than could be listed, and names a member without listing them', () => {
  const place = placeParts(address), tile = { face: 0, level: 13, i: 1, j: 2 };
  if (!place.ok) expect.fail(address);
  const many = { ...population, count: 4e9, groupCount: 2e9 }, census = animalInventory(place.value, tile, spot, { moment: 0n, areaM2: 1e6, populations: [many] });
  if (!census.ok) expect.fail(JSON.stringify(census.error));
  expect(census.value.count).toBe(4e9);
  const few = animalInventory(place.value, tile, spot, { moment: 0n, areaM2: 1e6, populations: [population] });
  if (!few.ok) expect.fail(JSON.stringify(few.error));
  const { address: of, groups } = few.value;
  expect(groups.map(({ memberAddress: member }, n) => member(1) === memberAddress(of, population, n, 1))).toEqual([true, true, true]);
  expect(groups.reduce((sum, { count }) => sum + count, 0)).toBe(few.value.count);
});
