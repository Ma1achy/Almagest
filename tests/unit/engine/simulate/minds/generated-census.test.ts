import type { Spot, Take } from '../../../../../src/universe/address/faces';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { valueOf } from '../../../names/value';
import { isAnimal, surfaceCells } from '../../../../../src/makers/life/biospheres/fields';
import { expect, it } from 'vitest';
import { USUAL_UNIVERSE } from '../../../../../src/core/random/universe';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import minds from '../../../../../src/engine/simulate/minds/plug';
import type { MindsSummary } from '../../../../../src/makers/life/biospheres/minds';
import { askBare } from '../../../../../src/ui/agent/serve.dev';
import { parse, wordsOf } from '../../../../../src/ui/verbs.mjs';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../src/universe/catalogue';
import { sessionFor } from '../../../engine/render/frame/session';
import { woodland } from '../../../search/field/woodland';

it('reads the seed 14 animal census and accounts for the groups in its home tile', async () => {
  const address = '10/-6/-17/16/0>10/-2/2/0/35>A1';
  const seed = 14;
  // source: the world of seeded.test.ts, at the date when its first tool users come
  const moment = -60694338286500613397301040n;
  const take = (await sessionFor(seed, defaultCamera()).faces()).take(minds);
  const ground = valueOf(await atPlace(take, 'ground', { address, moment }));
  const life = valueOf(await atPlace(take, 'life', { address, moment }));
  const faunaAt = (spot: Spot) => valueOf(life.web(spot)).species.filter(({ record }) => isAnimal(record));
  const spot = surfaceCells(ground.radiusM, 2).map(home => ({ ...home.spot, cellM: 40 })).find(spot => faunaAt(spot).length > 0);
  if (!spot) expect.fail('The world of the first tool users must keep animals');
  const reading = await atPlace(take, 'minds', { address, moment });
  if (!reading.ok) expect.fail(JSON.stringify(reading.error));
  const numbers = reading.value.numbers?.(spot, 1e6);
  if (!numbers?.ok) expect.fail(JSON.stringify(numbers?.error));
  expect(numbers.value.populations.map(row => row.speciesId)).toEqual(faunaAt(spot).map(({ record }) => record.id));
  expect(numbers.value.populations.reduce((count, row) => count + row.count, 0)).toBeGreaterThan(0);

  await checkInventory(take, address, moment, spot);
});

it('runs the woodland animal census example and accounts for the groups in its home tile', async () => {
  const words = wordsOf(minds.verbs[0]!.example), request = parse(words);
  const home = woodland().address;
  const address = placeKey({ ...home, galaxy: keyOf(home.galaxy!) });
  expect(request.flags.address).toBe(address);
  const session = sessionFor(USUAL_UNIVERSE, defaultCamera());
  const { value: numbers } = await askBare(session, words) as { value: MindsSummary };
  expect(numbers.populations.length).toBeGreaterThan(5);

  const take = (await session.faces()).take(minds);
  const spot = { direction: request.args.slice(1, 4).map(Number) as [number, number, number], cellM: Number(request.args[4]) };

  await checkInventory(take, address, 0n, spot);
});

async function checkInventory(take: Take, address: string, moment: bigint, spot: Spot) {
  const reading = await atPlace(take, 'minds', { address, moment });
  if (!reading.ok) expect.fail(JSON.stringify(reading.error));
  const residents = await reading.value.inventory?.(spot);
  if (!residents?.ok) expect.fail(JSON.stringify(residents?.error));
  const inventory = residents.value;
  expect(inventory.groups.length).toBeGreaterThan(0);
  const tileNumbers = reading.value.numbers?.(inventory.spot, inventory.areaM2);
  if (!tileNumbers?.ok) expect.fail(JSON.stringify(tileNumbers?.error));
  for (const row of tileNumbers.value.populations) {
    const groups = inventory.groups.filter(group => group.population.speciesId === row.speciesId);
    expect(groups).toHaveLength(row.groupCount);
    expect(groups.reduce((total, group) => total + group.count, 0)).toBe(row.count);
  }
  expect(inventory.groups.reduce((count, group) => count + group.count, 0))
    .toBe(tileNumbers.value.populations.reduce((count, population) => count + population.count, 0));
}
