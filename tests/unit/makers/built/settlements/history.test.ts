import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { ALL_PEOPLE_BASES, deriveWorldPeople, evaluateCivilisationAt } from '../../../../../src/makers/built/settlements';
import { historyOf } from '../../../../../src/makers/built/settlements/people/history';
import plug from '../../../../../src/makers/built/settlements/plug';
import type { Take } from '../../../../../src/universe/address/faces';
import { NONE } from '../../../../../src/universe/common';
import { EARTH, EARTH_GIVES, WORLDS } from './civilisation-worlds';

const human = ALL_PEOPLE_BASES.find(base => base.family === 'human')!;
const swimmers = ALL_PEOPLE_BASES.find(base => base.environment.medium === 'water')!;
const bases = ALL_PEOPLE_BASES.filter(base => base.family === 'other' && base.environment.medium === 'air');
const worlds = [
  { name: 'Earth-like', causes: EARTH, baseRecord: human, useful: 'stars' },
  { name: 'heavy', causes: WORLDS['heavy pull'], baseRecord: bases[0]!, useful: 'orbit' },
  { name: 'no ore', causes: WORLDS['no ore'], baseRecord: bases[1]!, useful: 'farming' },
  { name: 'ocean', causes: { ...EARTH, waterShare: 1, arableShare: 0,
    gives: { ...EARTH_GIVES, workableNativeMetalKg: 1e6, underwaterPowerW: 1e12, underwaterFoodW: 1e10 } },
  baseRecord: swimmers, useful: 'electric' },
];

it.each(worlds)('reads twenty ordered dates for the $name people and through abandonment', ({ causes, baseRecord, useful }) => {
  const record = deriveWorldPeople(causes, { peoplesRarity: 1, includeOtherSocieties: true }, {
    forcePresent: true, origin: 'native', originMoment: 0n, peopleSeed: 5, baseRecord, development: { choosesToStay: false },
  })!;
  const rows = historyOf(record);
  expect(rows).toHaveLength(20);
  expect(rows[0]).toMatchObject({ stage: 'pre-origin' });
  expect(rows.some(row => (row.active as readonly string[]).includes(useful))).toBe(true);
  expect(rows.slice(-4).map(row => row.elapsedYears - record.fall.years)).toEqual([1, 100, 1000, 100_000_000]);
  expect(rows.at(-1)).toMatchObject({ stage: 'ruins', populationCount: 0 });
  expect([...rows].reverse().map(row => evaluateCivilisationAt(record, BigInt(row.moment)).populationCount).reverse())
    .toEqual(rows.map(row => row.populationCount));
  expect(rows.every((row, index) => index === 0 || BigInt(row.moment) > BigInt(rows[index - 1]!.moment))).toBe(true);
});

it('exposes the dated plan through the settlement command', async () => {
  const people = deriveWorldPeople(EARTH, { peoplesRarity: 1 }, { forcePresent: true, baseRecord: human })!;
  const take = (async () => succeeded({ of: async () => succeeded({ people }) })) as Take;
  expect(await plug.verbs[0]!.answer({ address: EARTH.bodyAddress, args: ['history'], flags: {}, seed: 1, how: NONE, moment: 0n, take }))
    .toEqual(succeeded({ address: EARTH.bodyAddress, dates: historyOf(people) }));
});
