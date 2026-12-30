import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import type { Goods } from '../../../../../src/makers/built/goods/shape';
import { ALL_PEOPLE_BASES, deriveWorldPeople, momentAtElapsedYears } from '../../../../../src/makers/built/settlements';
import { dwellersOf } from '../../../../../src/engine/simulate/dwellers/dweller';
import { dwellersAsked } from '../../../../../src/engine/simulate/dwellers/asked';
import { economyAt } from '../../../../../src/engine/simulate/goods/economy-at';
import { goodsAsked } from '../../../../../src/engine/simulate/goods/asked';
import type { Take } from '../../../../../src/universe/address/faces';
// @ts-expect-error plain JavaScript, without types
import { judged } from '../../../../../tools/cli/inspect/every-verb.mjs';
import { EARTH } from '../../../makers/built/settlements/civilisation-worlds';
import { valueOf } from '../../../names/value';

it('answers the goods and one dweller of a people with what the check of every verb asks for', async () => {
  const people = deriveWorldPeople(EARTH, { peoplesRarity: 1, includeOtherSocieties: true },
    { forcePresent: true, origin: 'native', originMoment: 0n, baseRecord: ALL_PEOPLE_BASES.find(p => p.family === 'human')!, development: { choosesToStay: false } })!;
  const moment = momentAtElapsedYears(0n, 9800), all = valueOf(economyAt(people, moment)), address = '10/35/-9/-16/0>9/0/1/1/69>A1';
  const goods: Goods = { all, at: town => all.towns.find(t => t.town.address === town) };
  const given = { goods, dwellers: dwellersOf(people, all, moment, 86400) };
  const take = (async (name: keyof typeof given) => succeeded({ of: async () => succeeded(given[name]) })) as unknown as Take;
  const ask = (...args: string[]) => ({ args, flags: { address }, address: null, moment, take });
  const summary = valueOf(await goodsAsked(ask('summary'))) as { massBalance: { inKg: number; outKg: number } };
  const seen = { args: ['summary', '--address', address] };
  expect(judged('goods', summary, seen)).toMatchObject({ holds: true });
  expect(judged('goods', { ...summary, massBalance: { ...summary.massBalance, outKg: 0.9 * summary.massBalance.outKg } }, seen).holds).toBe(false);
  const one = valueOf(await dwellersAsked(ask('one', '0', '12'))) as { ageYears: number };
  expect(judged('dwellers', one, {})).toMatchObject({ holds: true });
  expect(judged('dwellers', { ...one, ageYears: -1 }, {}).holds).toBe(false);
});
