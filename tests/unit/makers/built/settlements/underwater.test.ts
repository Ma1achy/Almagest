import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import {
  ALL_PEOPLE_BASES, buildOrbitalNets, deriveWorldPeople, evaluateCivilisationAt, momentAtElapsedYears,
} from '../../../../../src/makers/built/settlements';
import plug from '../../../../../src/makers/built/settlements/plug';
import type { FaceName, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { EARTH, EARTH_GIVES } from './civilisation-worlds';

const swimmers = ALL_PEOPLE_BASES.find(record => record.environment.medium === 'water')!;
const world = { ...EARTH, waterShare: 1, arableShare: 0 };
const options = { forcePresent: true, origin: 'native', originMoment: 0n, baseRecord: swimmers,
  development: { choosesToStay: false } } as const;
const config = { peoplesRarity: 1, includeOtherSocieties: true };

it('uses supplied cold metal and underwater power to reach electricity without fire or steam', () => {
  const causes = { ...world, gives: { ...EARTH_GIVES, workableNativeMetalKg: 1e6, underwaterPowerW: 1e12, underwaterFoodW: 1e10 } };
  const people = deriveWorldPeople(causes, config, options)!;
  const { fire, metal, farming, steam, electric, orbit } = people.plan.steps;
  expect([fire.possible, farming.possible, steam.possible, orbit.possible]).toEqual([false, true, false, true]);
  expect([metal.passedVia, electric.passedVia]).toEqual(['by cold working', 'by water currents']);
  expect(electric.firstReachedYears).toBeGreaterThan(metal.firstReachedYears!);
  expect(orbit.passedVia).toBe('from the sea surface');

  const before = evaluateCivilisationAt(people, 0n);
  const after = evaluateCivilisationAt(people, momentAtElapsedYears(0n, electric.firstReachedYears! + 1));
  expect(before.development.energy.waterW).toBe(0);
  expect(after.development.energy.waterW).toBeGreaterThan(0);
  expect(after.development.energy.fossilW).toBe(0);
  expect(buildOrbitalNets(causes, after).emissions).toMatchObject({ smokeFluxKgS: 0 });
});

it('tells which underwater readings are missing without awarding cultivation or skilled metal work', () => {
  const people = deriveWorldPeople({ ...world, gives: EARTH_GIVES }, config, options)!;
  const { farming, metal, electric } = people.plan.steps;
  expect([farming.possible, metal.possible, electric.possible]).toEqual([false, false, false]);
  expect(people.plan.unknown).toEqual([
    'native metal that can be worked cold', 'power available under water', 'food that can be cultivated under water',
  ]);
});

it('answers for the underwater people while reporting the missing underwater placement', async () => {
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
  const people = deriveWorldPeople({ ...world, bodyAddress: address }, config, options)!;
  const take = (async (name: FaceName) => name === 'native-peoples'
    ? succeeded({ of: async () => succeeded(people) })
    : name === 'changes' ? succeeded({ of: async () => succeeded({ version: 0 }) })
    : failed({ kind: 'not-in-yet', face: name, asker: 'settlements' })) as Take;
  const face = await plug.gives.peoples.open(take, { seed: world.universeSeed, how: { ...NONE, imagined: 1, peoples: 1 } });
  const response = await face.of({ address, moment: 0n });
  expect(response.ok).toBe(true);
  if (!response.ok) return;
  expect(response.value.people).toBe(people);
  const missing = failed({ kind: 'part-not-in-yet', what: 'underwater settlement sites and ground plans' });
  expect(response.value.sites({ direction: [1, 0, 0], cellM: 5 }, 200, 10)).toEqual(missing);
  expect(await response.value.world?.()).toEqual(missing);
});
